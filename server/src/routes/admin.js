import { Router } from 'express';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import { db, json, getSetting, setSetting } from '../db.js';
import { ah, parse, HttpError, audit, uniqueSlug, inr } from '../util.js';
import { requirePerm, permissionsFor } from '../auth.js';
import { PRODUCT_SELECT, serializeProduct, getProduct, CONDITIONS, APPLIANCE_TYPES, APPLIANCE_LABEL } from '../catalog.js';
import { upload, saveImage } from '../services/uploads.js';
import { notifyUser, integrationStatus } from '../services/notify.js';
import { razorpayEnabled, refundPayment } from '../services/razorpay.js';
import { orderDetail, cancelOrder, renderInvoice } from './account.js';
import { publicBooking } from './public.js';

const r = Router();
r.use((req, _res, next) => (req.user && ['admin', 'staff'].includes(req.user.role)) ? next() : next(new HttpError(req.user ? 403 : 401, 'Staff access only')));

export const PERMISSIONS = ['dashboard', 'products', 'categories', 'orders', 'bookings', 'technicians', 'customers', 'payments', 'service_areas', 'reviews', 'coupons', 'reports', 'content', 'media', 'notifications', 'support', 'users', 'settings', 'audit'];

const can = (req, perm) => { const p = permissionsFor(req.user.role); return p.includes('*') || p.includes(perm); };

// ---- generic CRUD for configuration tables ------------------------------------
function crud(path, table, perm, schema, { order = 'id', transform = x => x } = {}) {
  r.get(`/${path}`, requirePerm(perm), (_req, res) => res.json(db.prepare(`SELECT * FROM ${table} ORDER BY ${order}`).all()));
  const write = id => ah(async (req, res) => {
    const data = transform(parse(schema, req.body));
    const cols = Object.keys(data);
    const vals = cols.map(c => typeof data[c] === 'boolean' ? (data[c] ? 1 : 0) : data[c]);
    try {
      if (id) {
        const ch = db.prepare(`UPDATE ${table} SET ${cols.map(c => `${c} = ?`).join(', ')} WHERE ${id} = ?`).run(...vals, req.params.key).changes;
        if (!ch) throw new HttpError(404, 'Record not found');
        audit(req, 'update', table, req.params.key, data);
        res.json(db.prepare(`SELECT * FROM ${table} WHERE ${id} = ?`).get(req.params.key));
      } else {
        const info = db.prepare(`INSERT INTO ${table}(${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`).run(...vals);
        audit(req, 'create', table, info.lastInsertRowid, data);
        res.status(201).json(db.prepare(`SELECT * FROM ${table} WHERE rowid = ?`).get(info.lastInsertRowid));
      }
    } catch (e) {
      if (String(e.message).includes('UNIQUE')) throw new HttpError(409, 'A record with this value already exists');
      throw e;
    }
  });
  const key = table === 'seo_pages' ? 'path' : 'id';
  r.post(`/${path}`, requirePerm(perm), write(null));
  r.put(`/${path}/:key`, requirePerm(perm), write(key));
  r.delete(`/${path}/:key`, requirePerm(perm), ah(async (req, res) => {
    try { db.prepare(`DELETE FROM ${table} WHERE ${key} = ?`).run(req.params.key); }
    catch (e) { if (String(e.message).includes('FOREIGN KEY')) throw new HttpError(409, 'This record is in use. Deactivate it instead.'); throw e; }
    audit(req, 'delete', table, req.params.key);
    res.json({ ok: true });
  }));
}
const optStr = (max = 200) => z.string().trim().max(max).optional().nullable().transform(v => v || null);
const optInt = () => z.union([z.coerce.number().int(), z.literal(''), z.null()]).optional().transform(v => v === '' || v == null ? null : v);

crud('categories', 'categories', 'categories', z.object({
  name: z.string().trim().min(2).max(80), slug: z.string().trim().regex(/^[a-z0-9-]+$/).max(80), appliance_type: z.enum(APPLIANCE_TYPES),
  description: optStr(400), image: optStr(300), sort: z.coerce.number().int().default(0), is_active: z.boolean().default(true),
}), { order: 'sort, id' });
crud('coupons', 'coupons', 'coupons', z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,30}$/), description: optStr(200), type: z.enum(['percent', 'flat']),
  value: z.coerce.number().int().positive(), min_order: z.coerce.number().int().min(0).default(0), max_discount: optInt(),
  starts_at: optStr(30), ends_at: optStr(30), usage_limit: optInt(), is_active: z.boolean().default(true),
}).refine(c => c.type !== 'percent' || c.value <= 90, { message: 'Percentage must be 90 or less', path: ['value'] }), { order: 'id DESC' });
crud('service-areas', 'service_areas', 'service_areas', z.object({
  pincode: z.string().trim().regex(/^\d{6}$/), area: z.string().trim().min(2).max(80), city: z.string().trim().min(2).max(60).default('Hyderabad'), is_active: z.boolean().default(true),
}), { order: 'area' });
crud('repair-charges', 'repair_charges', 'settings', z.object({
  appliance_type: z.enum(APPLIANCE_TYPES), service: z.string().trim().min(2).max(100), price_from: optInt(), notes: optStr(300), is_active: z.boolean().default(true), sort: z.coerce.number().int().default(0),
}), { order: 'appliance_type, sort, id' });
crud('booking-statuses', 'booking_statuses', 'settings', z.object({
  code: z.string().trim().regex(/^[a-z0-9_]{2,40}$/), label: z.string().trim().min(2).max(60), sort: z.coerce.number().int().default(0),
  is_terminal: z.boolean().default(false), technician_can_set: z.boolean().default(false), is_active: z.boolean().default(true),
}), { order: 'sort' });
crud('banners', 'banners', 'content', z.object({
  title: z.string().trim().min(2).max(120), subtitle: optStr(300), image: z.string().trim().min(5).max(300), link: optStr(300),
  placement: z.string().trim().max(40).default('home'), sort: z.coerce.number().int().default(0), is_active: z.boolean().default(true),
}), { order: 'placement, sort' });
crud('seo', 'seo_pages', 'content', z.object({
  path: z.string().trim().regex(/^\/[a-z0-9\-/]*$/).max(120), title: z.string().trim().min(5).max(70), description: optStr(170), og_image: optStr(300),
}), { order: 'path' });

// ---- dashboard -------------------------------------------------------------------
r.get('/dashboard', requirePerm('dashboard'), (req, res) => {
  const n = (sql, ...a) => db.prepare(sql).get(...a).n;
  const terminal = "(SELECT code FROM booking_statuses WHERE is_terminal = 1)";
  const data = {
    total_orders: n("SELECT COUNT(*) n FROM orders WHERE status != 'Cancelled'"),
    total_bookings: n('SELECT COUNT(*) n FROM repair_bookings'),
    pending_bookings: n(`SELECT COUNT(*) n FROM repair_bookings WHERE status NOT IN ${terminal}`),
    completed_repairs: n("SELECT COUNT(*) n FROM repair_bookings WHERE status = 'completed'"),
    active_products: n("SELECT COUNT(*) n FROM products WHERE status = 'available'"),
    sold_products: n("SELECT COUNT(*) n FROM products WHERE status = 'sold'"),
    demo_products: n('SELECT COUNT(*) n FROM products WHERE is_demo = 1'),
    customers: n("SELECT COUNT(*) n FROM users WHERE role = 'customer'"),
    active_technicians: n("SELECT COUNT(*) n FROM users u JOIN technicians t ON t.user_id = u.id WHERE u.is_active = 1"),
    open_support: n("SELECT COUNT(*) n FROM support_requests WHERE status = 'open'"),
    unread_notifications: n("SELECT COUNT(*) n FROM notifications WHERE audience = 'staff' AND read_at IS NULL"),
    recent_bookings: db.prepare('SELECT id, ref, name, appliance_type, status, created_at FROM repair_bookings ORDER BY id DESC LIMIT 6').all(),
    recent_orders: db.prepare('SELECT id, ref, total, status, payment_status, created_at, is_demo FROM orders ORDER BY id DESC LIMIT 6').all(),
    integrations: integrationStatus(),
  };
  if (can(req, 'payments')) {
    // Revenue = money actually received (paid payments) minus refunds; excludes demo orders.
    data.total_revenue = n("SELECT COALESCE(SUM(p.amount),0) n FROM payments p LEFT JOIN orders o ON o.id = p.order_id WHERE p.status = 'paid' AND COALESCE(o.is_demo,0) = 0");
    data.demo_revenue = n("SELECT COALESCE(SUM(p.amount),0) n FROM payments p JOIN orders o ON o.id = p.order_id WHERE p.status = 'paid' AND o.is_demo = 1");
  }
  res.json(data);
});

// ---- products & inventory ------------------------------------------------------
const productSchema = z.object({
  name: z.string().trim().min(3).max(140), category_id: z.coerce.number().int().positive(), brand: z.string().trim().min(1).max(60), model: optStr(60),
  subtype: optStr(60), capacity_label: optStr(30), capacity_value: z.union([z.coerce.number().min(0), z.literal(''), z.null()]).optional().transform(v => v === '' || v == null ? null : v),
  price: z.coerce.number().int().positive(), reference_price: optInt(), reference_price_verified: z.boolean().default(false),
  condition: z.enum(CONDITIONS), energy_rating: optStr(20), energy_rating_verified: z.boolean().default(false), age_months: optInt(),
  inspection_status: z.enum(['Pending', 'Passed', 'Needs Attention']).default('Pending'), inspection_notes: optStr(1000),
  warranty_months: optInt(), warranty_terms: optStr(1000), delivery_info: optStr(500), location: z.string().trim().max(60).default('Hyderabad'),
  description: optStr(4000), specs: z.record(z.string(), z.string().max(200)).default({}),
  status: z.enum(['available', 'reserved', 'sold', 'hidden']).default('available'), is_featured: z.boolean().default(false), is_demo: z.boolean().default(false),
  stock: z.coerce.number().int().min(0).max(999).default(1), sku: optStr(40), seo_title: optStr(70), seo_description: optStr(170),
});
r.get('/products', requirePerm('products'), (req, res) => {
  const w = [], a = [];
  if (req.query.status) { w.push('p.status = ?'); a.push(req.query.status); }
  if (req.query.category_id) { w.push('p.category_id = ?'); a.push(req.query.category_id); }
  if (req.query.search) { w.push('(p.name LIKE ? OR p.brand LIKE ? OR p.model LIKE ? OR i.sku LIKE ?)'); a.push(...Array(4).fill(`%${req.query.search}%`)); }
  res.json(db.prepare(`${PRODUCT_SELECT} ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY p.id DESC`).all(...a).map(p => serializeProduct(p, { admin: true })));
});
r.get('/products/:id', requirePerm('products'), ah(async (req, res) => {
  const p = getProduct(req.params.id, { admin: true });
  if (!p) throw new HttpError(404, 'Product not found');
  res.json(p);
}));
function saveProduct(req, id) {
  const d = parse(productSchema, req.body);
  if (d.reference_price != null && d.reference_price < d.price) throw new HttpError(400, 'Reference price should not be lower than the selling price', { reference_price: ['Lower than price'] });
  const vals = {
    ...d, specs: JSON.stringify(d.specs), reference_price_verified: d.reference_price_verified ? 1 : 0, energy_rating_verified: d.energy_rating_verified ? 1 : 0,
    is_featured: d.is_featured ? 1 : 0, is_demo: d.is_demo ? 1 : 0,
  };
  const { stock, sku, ...cols } = vals;
  return db.transaction(() => {
    if (id) {
      cols.slug = uniqueSlug(`${d.brand} ${d.name}`, 'products', id);
      const ch = db.prepare(`UPDATE products SET ${Object.keys(cols).map(k => `${k} = @${k}`).join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = @id`).run({ ...cols, id }).changes;
      if (!ch) throw new HttpError(404, 'Product not found');
    } else {
      cols.slug = uniqueSlug(`${d.brand} ${d.name}`, 'products');
      id = db.prepare(`INSERT INTO products(${Object.keys(cols).join(',')}) VALUES (${Object.keys(cols).map(k => '@' + k).join(',')})`).run(cols).lastInsertRowid;
    }
    db.prepare('INSERT INTO inventory(product_id, stock, sku) VALUES (?,?,?) ON CONFLICT(product_id) DO UPDATE SET stock = excluded.stock, sku = excluded.sku, updated_at = CURRENT_TIMESTAMP').run(id, stock, sku);
    return id;
  })();
}
r.post('/products', requirePerm('products'), ah(async (req, res) => {
  const id = saveProduct(req); audit(req, 'create', 'product', id, { name: req.body.name, price: req.body.price });
  res.status(201).json(getProduct(id, { admin: true }));
}));
r.put('/products/:id', requirePerm('products'), ah(async (req, res) => {
  const before = db.prepare('SELECT price, status FROM products WHERE id = ?').get(req.params.id);
  const id = saveProduct(req, Number(req.params.id));
  audit(req, 'update', 'product', id, { price: [before?.price, req.body.price], status: [before?.status, req.body.status] });
  res.json(getProduct(id, { admin: true }));
}));
/** Quick inventory actions: price / stock / status (mark sold, hide, etc.) */
r.patch('/products/:id', requirePerm('products'), ah(async (req, res) => {
  const d = parse(z.object({ price: z.coerce.number().int().positive().optional(), stock: z.coerce.number().int().min(0).optional(), status: z.enum(['available', 'reserved', 'sold', 'hidden']).optional(), is_featured: z.boolean().optional() }), req.body);
  const p = db.prepare('SELECT * FROM products WHERE id = ?').get(req.params.id);
  if (!p) throw new HttpError(404, 'Product not found');
  db.transaction(() => {
    if (d.price != null) db.prepare('UPDATE products SET price = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(d.price, p.id);
    if (d.status) db.prepare('UPDATE products SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(d.status, p.id);
    if (d.is_featured != null) db.prepare('UPDATE products SET is_featured = ? WHERE id = ?').run(d.is_featured ? 1 : 0, p.id);
    if (d.stock != null || d.status === 'sold') db.prepare('INSERT INTO inventory(product_id, stock) VALUES (?,?) ON CONFLICT(product_id) DO UPDATE SET stock = excluded.stock, updated_at = CURRENT_TIMESTAMP').run(p.id, d.status === 'sold' ? 0 : d.stock);
  })();
  audit(req, 'inventory', 'product', p.id, d);
  res.json(getProduct(p.id, { admin: true }));
}));
r.delete('/products/:id', requirePerm('products'), ah(async (req, res) => {
  const p = db.prepare('SELECT id FROM products WHERE id = ?').get(req.params.id);
  if (!p) throw new HttpError(404, 'Product not found');
  const ordered = db.prepare('SELECT 1 FROM order_items WHERE product_id = ?').get(p.id);
  if (ordered) { db.prepare("UPDATE products SET status = 'hidden' WHERE id = ?").run(p.id); audit(req, 'hide', 'product', p.id); return res.json({ ok: true, hidden: true, message: 'Product has orders, so it was hidden instead of deleted' }); }
  db.prepare('DELETE FROM products WHERE id = ?').run(p.id);
  audit(req, 'delete', 'product', p.id);
  res.json({ ok: true });
}));
r.post('/products/:id/images', requirePerm('products'), upload.array('images', 10), ah(async (req, res) => {
  const p = db.prepare('SELECT id, name FROM products WHERE id = ?').get(req.params.id);
  if (!p) throw new HttpError(404, 'Product not found');
  if (!req.files?.length) throw new HttpError(400, 'Choose at least one image');
  let sort = db.prepare('SELECT COALESCE(MAX(sort), -1) m FROM product_images WHERE product_id = ?').get(p.id).m;
  for (const f of req.files) {
    const img = await saveImage(f, 'products', req.user.id);
    db.prepare('INSERT INTO product_images(product_id, url, thumb_url, alt, sort) VALUES (?,?,?,?,?)').run(p.id, img.url, img.thumb_url, p.name, ++sort);
  }
  audit(req, 'upload_images', 'product', p.id, { count: req.files.length });
  res.status(201).json(getProduct(p.id, { admin: true }));
}));
/** Attach an existing library image (e.g. from /assets) by URL. */
r.post('/products/:id/images/link', requirePerm('products'), ah(async (req, res) => {
  const d = parse(z.object({ url: z.string().regex(/^\/(assets|uploads)\/[\w\-/.]+\.(webp|jpg|jpeg|png)$/), thumb_url: optStr(300), alt: optStr(200) }), req.body);
  const p = db.prepare('SELECT id, name FROM products WHERE id = ?').get(req.params.id);
  if (!p) throw new HttpError(404, 'Product not found');
  const sort = db.prepare('SELECT COALESCE(MAX(sort), -1) + 1 m FROM product_images WHERE product_id = ?').get(p.id).m;
  db.prepare('INSERT INTO product_images(product_id, url, thumb_url, alt, sort) VALUES (?,?,?,?,?)').run(p.id, d.url, d.thumb_url, d.alt || p.name, sort);
  res.status(201).json(getProduct(p.id, { admin: true }));
}));
r.patch('/products/:id/images/:imageId', requirePerm('products'), ah(async (req, res) => {
  const d = parse(z.object({ alt: optStr(200), sort: z.coerce.number().int().optional() }), req.body);
  db.prepare('UPDATE product_images SET alt = COALESCE(?, alt), sort = COALESCE(?, sort) WHERE id = ? AND product_id = ?').run(d.alt, d.sort ?? null, req.params.imageId, req.params.id);
  res.json(getProduct(req.params.id, { admin: true }));
}));
r.delete('/products/:id/images/:imageId', requirePerm('products'), (req, res) => {
  db.prepare('DELETE FROM product_images WHERE id = ? AND product_id = ?').run(req.params.imageId, req.params.id);
  res.json(getProduct(req.params.id, { admin: true }));
});

// ---- orders ----------------------------------------------------------------------
const ORDER_STATUSES = ['Placed', 'Confirmed', 'Packed', 'Out for Delivery', 'Delivered', 'Cancelled'];
r.get('/orders', requirePerm('orders'), (req, res) => {
  const rows = db.prepare(`SELECT o.*, u.name customer_name, u.phone customer_phone FROM orders o JOIN users u ON u.id = o.user_id
    WHERE (? IS NULL OR o.status = ?) ORDER BY o.id DESC LIMIT 300`).all(req.query.status || null, req.query.status || null);
  res.json(rows.map(o => ({ ...o, shipping_address: json(o.shipping_address, {}) })));
});
r.get('/orders/:id', requirePerm('orders'), ah(async (req, res) => {
  const o = db.prepare('SELECT o.*, u.name customer_name, u.phone customer_phone, u.email customer_email FROM orders o JOIN users u ON u.id = o.user_id WHERE o.id = ?').get(req.params.id);
  if (!o) throw new HttpError(404, 'Order not found');
  res.json({ ...orderDetail(o), statuses: ORDER_STATUSES });
}));
r.get('/orders/:id/invoice', requirePerm('orders'), ah(async (req, res) => {
  const o = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id);
  if (!o) throw new HttpError(404, 'Order not found');
  res.type('html').send(renderInvoice(orderDetail(o)));
}));
r.post('/orders/:id/status', requirePerm('orders'), ah(async (req, res) => {
  const d = parse(z.object({ status: z.enum(ORDER_STATUSES), note: optStr(300), cod_collected: z.boolean().optional() }), req.body);
  const o = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id);
  if (!o) throw new HttpError(404, 'Order not found');
  if (o.status === 'Cancelled') throw new HttpError(409, 'Cancelled orders cannot be changed');
  if (d.status === 'Cancelled') cancelOrder(o, req.user.id, d.note || 'Cancelled by staff');
  else db.transaction(() => {
    db.prepare('UPDATE orders SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(d.status, o.id);
    db.prepare('INSERT INTO order_status_history(order_id, status, note, actor_id) VALUES (?,?,?,?)').run(o.id, d.status, d.note, req.user.id);
    if (d.status === 'Delivered') {
      // Sold out units are now sold; COD can be recorded as collected.
      for (const it of db.prepare('SELECT product_id FROM order_items WHERE order_id = ?').all(o.id))
        db.prepare("UPDATE products SET status = 'sold', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND (SELECT stock FROM inventory WHERE product_id = ?) = 0").run(it.product_id, it.product_id);
      if (o.payment_method === 'cod' && d.cod_collected && o.payment_status !== 'paid') {
        db.prepare("INSERT INTO payments(order_id, provider, amount, status) VALUES (?, 'cash', ?, 'paid')").run(o.id, o.total);
        db.prepare("UPDATE orders SET payment_status = 'paid' WHERE id = ?").run(o.id);
      }
    }
  })();
  audit(req, 'order.status', 'order', o.id, d);
  const cust = db.prepare('SELECT email FROM users WHERE id = ?').get(o.user_id);
  await notifyUser(o.user_id, 'order', `Order ${o.ref}: ${d.status}`, d.note || '', `/account/orders/${o.ref}`, cust?.email);
  res.json(orderDetail(db.prepare('SELECT * FROM orders WHERE id = ?').get(o.id)));
}));

// ---- payments ------------------------------------------------------------------
r.get('/payments', requirePerm('payments'), (_req, res) => res.json(db.prepare(`
  SELECT p.*, o.ref order_ref, o.is_demo, b.ref booking_ref FROM payments p LEFT JOIN orders o ON o.id = p.order_id LEFT JOIN repair_bookings b ON b.id = p.booking_id ORDER BY p.id DESC LIMIT 500`).all()
  .map(p => ({ ...p, raw: undefined }))));
r.post('/payments/:id/refund', requirePerm('payments'), ah(async (req, res) => {
  const d = parse(z.object({ amount: optInt() }), req.body);
  const p = db.prepare('SELECT * FROM payments WHERE id = ?').get(req.params.id);
  if (!p) throw new HttpError(404, 'Payment not found');
  if (p.status !== 'paid') throw new HttpError(409, 'Only paid payments can be refunded');
  if (p.provider === 'razorpay') {
    if (!razorpayEnabled()) throw new HttpError(422, 'Razorpay is not configured');
    const refund = await refundPayment(p.provider_payment_id, d.amount);
    db.prepare("UPDATE payments SET status = 'refund_pending', refund_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(refund.id, p.id);
  } else {
    // Cash/UPI collected manually: record that the refund was handed back.
    db.prepare("UPDATE payments SET status = 'refunded', updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(p.id);
  }
  if (p.order_id) db.prepare("UPDATE orders SET payment_status = ? WHERE id = ?").run(p.provider === 'razorpay' ? 'refund_pending' : 'refunded', p.order_id);
  audit(req, 'refund', 'payment', p.id, d);
  res.json({ ok: true });
}));

// ---- repair bookings -------------------------------------------------------------
r.get('/bookings', requirePerm('bookings'), (req, res) => {
  const rows = db.prepare(`SELECT b.*, t.name technician_name FROM repair_bookings b LEFT JOIN users t ON t.id = b.technician_id
    WHERE (? IS NULL OR b.status = ?) AND (? IS NULL OR b.appliance_type = ?) AND (? IS NULL OR b.ref LIKE ? OR b.name LIKE ? OR b.phone LIKE ?)
    ORDER BY b.id DESC LIMIT 300`).all(req.query.status || null, req.query.status || null, req.query.type || null, req.query.type || null,
    req.query.search || null, `%${req.query.search}%`, `%${req.query.search}%`, `%${req.query.search}%`);
  res.json(rows);
});
r.get('/bookings/:id', requirePerm('bookings'), ah(async (req, res) => {
  const b = db.prepare('SELECT * FROM repair_bookings WHERE id = ?').get(req.params.id);
  if (!b) throw new HttpError(404, 'Booking not found');
  res.json({
    ...b, ...publicBooking(b), id: b.id, phone: b.phone, email: b.email, photo_url: b.photo_url, technician_id: b.technician_id,
    completion_notes: b.completion_notes, payment_mode: b.payment_mode,
    notes: db.prepare('SELECT n.*, u.name author FROM booking_notes n LEFT JOIN users u ON u.id = n.author_id WHERE booking_id = ? ORDER BY n.id').all(b.id),
    photos: db.prepare('SELECT * FROM booking_photos WHERE booking_id = ? ORDER BY id').all(b.id),
    estimates: db.prepare('SELECT * FROM repair_estimates WHERE booking_id = ? ORDER BY id DESC').all(b.id).map(e => ({ ...e, items: json(e.items, []) })),
    assignments: db.prepare('SELECT a.*, u.name technician_name, s.name assigned_by_name FROM technician_assignments a JOIN users u ON u.id = a.technician_id LEFT JOIN users s ON s.id = a.assigned_by WHERE booking_id = ? ORDER BY a.id DESC').all(b.id),
    payments: db.prepare('SELECT * FROM payments WHERE booking_id = ?').all(b.id),
  });
}));
r.post('/bookings/:id/assign', requirePerm('bookings'), ah(async (req, res) => {
  const { technician_id } = parse(z.object({ technician_id: z.coerce.number().int().positive() }), req.body);
  const b = db.prepare('SELECT * FROM repair_bookings WHERE id = ?').get(req.params.id);
  if (!b) throw new HttpError(404, 'Booking not found');
  const t = db.prepare("SELECT u.* FROM users u JOIN technicians t ON t.user_id = u.id WHERE u.id = ? AND u.is_active = 1").get(technician_id);
  if (!t) throw new HttpError(400, 'Technician not found or inactive');
  db.transaction(() => {
    db.prepare('UPDATE technician_assignments SET is_current = 0 WHERE booking_id = ?').run(b.id);
    db.prepare('INSERT INTO technician_assignments(booking_id, technician_id, assigned_by) VALUES (?,?,?)').run(b.id, t.id, req.user.id);
    const st = db.prepare("SELECT code FROM booking_statuses WHERE code = 'technician_assigned' AND is_active = 1").get() ? 'technician_assigned' : b.status;
    db.prepare('UPDATE repair_bookings SET technician_id = ?, status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(t.id, st, b.id);
    db.prepare('INSERT INTO booking_status_history(booking_id, status, note, actor_id, actor_role) VALUES (?,?,?,?,?)').run(b.id, st, `Assigned to ${t.name}`, req.user.id, req.user.role);
  })();
  audit(req, 'booking.assign', 'repair_booking', b.id, { technician_id });
  await notifyUser(t.id, 'job', `New job ${b.ref}`, `${APPLIANCE_LABEL[b.appliance_type]} · ${b.pincode}`, `/technician/jobs/${b.id}`, t.email);
  await notifyUser(b.user_id, 'booking', `Technician assigned for ${b.ref}`, `${t.name} will contact you.`, '/account/bookings', b.email);
  res.json({ ok: true });
}));
r.post('/bookings/:id/status', requirePerm('bookings'), ah(async (req, res) => {
  const d = parse(z.object({ status: z.string().min(2).max(40), note: optStr(500), final_amount: optInt(), payment_status: z.enum(['unpaid', 'paid', 'waived']).optional(), payment_mode: optStr(30) }), req.body);
  const b = db.prepare('SELECT * FROM repair_bookings WHERE id = ?').get(req.params.id);
  if (!b) throw new HttpError(404, 'Booking not found');
  const s = db.prepare('SELECT * FROM booking_statuses WHERE code = ?').get(d.status);
  if (!s) throw new HttpError(400, 'Unknown status');
  db.transaction(() => {
    db.prepare(`UPDATE repair_bookings SET status = ?, final_amount = COALESCE(?, final_amount), payment_status = COALESCE(?, payment_status), payment_mode = COALESCE(?, payment_mode),
      completed_at = CASE WHEN ? = 'completed' THEN COALESCE(completed_at, CURRENT_TIMESTAMP) ELSE completed_at END, updated_at = CURRENT_TIMESTAMP WHERE id = ?`)
      .run(d.status, d.final_amount, d.payment_status || null, d.payment_mode, d.status, b.id);
    db.prepare('INSERT INTO booking_status_history(booking_id, status, note, actor_id, actor_role) VALUES (?,?,?,?,?)').run(b.id, d.status, d.note, req.user.id, req.user.role);
    if (d.payment_status === 'paid' && b.payment_status !== 'paid' && (d.final_amount ?? b.final_amount) > 0)
      db.prepare("INSERT INTO payments(booking_id, provider, amount, status) VALUES (?,?,?, 'paid')").run(b.id, d.payment_mode || 'cash', d.final_amount ?? b.final_amount);
  })();
  audit(req, 'booking.status', 'repair_booking', b.id, d);
  await notifyUser(b.user_id, 'booking', `${b.ref}: ${s.label}`, d.note || '', '/account/bookings', b.email);
  res.json({ ok: true });
}));
r.post('/bookings/:id/notes', requirePerm('bookings'), ah(async (req, res) => {
  const d = parse(z.object({ note: z.string().trim().min(2).max(2000), kind: z.enum(['internal', 'inspection', 'work']).default('internal') }), req.body);
  db.prepare('INSERT INTO booking_notes(booking_id, author_id, kind, note) VALUES (?,?,?,?)').run(req.params.id, req.user.id, d.kind, d.note);
  res.status(201).json({ ok: true });
}));
r.post('/estimates/:id/status', requirePerm('bookings'), ah(async (req, res) => {
  const d = parse(z.object({ status: z.enum(['shared', 'approved', 'rejected']) }), req.body);
  db.prepare('UPDATE repair_estimates SET status = ? WHERE id = ?').run(d.status, req.params.id);
  audit(req, 'estimate.status', 'repair_estimate', req.params.id, d);
  res.json({ ok: true });
}));

// ---- technicians, customers, staff users --------------------------------------
r.get('/technicians', requirePerm('technicians'), (_req, res) => res.json(db.prepare(`
  SELECT u.id, u.name, u.email, u.phone, u.is_active, u.last_login_at, t.skills, t.experience_years, t.is_available,
    (SELECT COUNT(*) FROM repair_bookings b LEFT JOIN booking_statuses s ON s.code = b.status WHERE b.technician_id = u.id AND COALESCE(s.is_terminal,0) = 0) open_jobs,
    (SELECT COUNT(*) FROM repair_bookings b WHERE b.technician_id = u.id AND b.status = 'completed') completed_jobs
  FROM users u JOIN technicians t ON t.user_id = u.id ORDER BY u.name`).all().map(t => ({ ...t, skills: json(t.skills, []) }))));

const staffUserSchema = z.object({
  name: z.string().trim().min(2).max(80), email: z.string().trim().toLowerCase().email(), phone: z.string().trim().regex(/^[6-9]\d{9}$/),
  password: z.string().min(8).max(72).optional().or(z.literal('')), is_active: z.boolean().default(true),
});
async function upsertUser(req, role, id) {
  const d = parse(staffUserSchema, req.body);
  if (!id && !d.password) throw new HttpError(400, 'Set an initial password', { password: ['Required'] });
  const clash = db.prepare('SELECT id FROM users WHERE (email = ? OR phone = ?) AND id != COALESCE(?, -1)').get(d.email, d.phone, id ?? null);
  if (clash) throw new HttpError(409, 'Email or phone already belongs to another account');
  const hash = d.password ? await bcrypt.hash(d.password, 12) : null;
  if (id) {
    db.prepare('UPDATE users SET name = ?, email = ?, phone = ?, is_active = ?, password_hash = COALESCE(?, password_hash), updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(d.name, d.email, d.phone, d.is_active ? 1 : 0, hash, id);
    return id;
  }
  return db.prepare('INSERT INTO users(role, name, email, phone, password_hash, is_active) VALUES (?,?,?,?,?,?)').run(role, d.name, d.email, d.phone, hash, d.is_active ? 1 : 0).lastInsertRowid;
}
const techExtra = z.object({ skills: z.array(z.enum(APPLIANCE_TYPES)).default([]), experience_years: optInt(), is_available: z.boolean().default(true) });
r.post('/technicians', requirePerm('users'), ah(async (req, res) => {
  const x = parse(techExtra, req.body);
  const id = await upsertUser(req, 'technician');
  db.prepare('INSERT INTO technicians(user_id, skills, experience_years, is_available) VALUES (?,?,?,?)').run(id, JSON.stringify(x.skills), x.experience_years, x.is_available ? 1 : 0);
  audit(req, 'create', 'technician', id, { name: req.body.name });
  res.status(201).json({ id });
}));
r.put('/technicians/:id', requirePerm('users'), ah(async (req, res) => {
  if (!db.prepare('SELECT 1 FROM technicians WHERE user_id = ?').get(req.params.id)) throw new HttpError(404, 'Technician not found');
  const x = parse(techExtra, req.body);
  await upsertUser(req, 'technician', Number(req.params.id));
  db.prepare('UPDATE technicians SET skills = ?, experience_years = ?, is_available = ? WHERE user_id = ?').run(JSON.stringify(x.skills), x.experience_years, x.is_available ? 1 : 0, req.params.id);
  audit(req, 'update', 'technician', req.params.id);
  res.json({ ok: true });
}));

r.get('/customers', requirePerm('customers'), (req, res) => res.json(db.prepare(`
  SELECT u.id, u.name, u.email, u.phone, u.is_active, u.created_at, u.last_login_at,
    (SELECT COUNT(*) FROM orders o WHERE o.user_id = u.id) orders, (SELECT COUNT(*) FROM repair_bookings b WHERE b.user_id = u.id) bookings
  FROM users u WHERE u.role = 'customer' AND (? IS NULL OR u.name LIKE ? OR u.email LIKE ? OR u.phone LIKE ?) ORDER BY u.id DESC LIMIT 500`)
  .all(req.query.search || null, ...Array(3).fill(`%${req.query.search}%`))));
r.get('/customers/:id', requirePerm('customers'), ah(async (req, res) => {
  const u = db.prepare("SELECT id, name, email, phone, is_active, created_at, last_login_at FROM users WHERE id = ? AND role = 'customer'").get(req.params.id);
  if (!u) throw new HttpError(404, 'Customer not found');
  res.json({ ...u, addresses: db.prepare('SELECT * FROM addresses WHERE user_id = ?').all(u.id), orders: db.prepare('SELECT id, ref, total, status, payment_status, created_at FROM orders WHERE user_id = ? ORDER BY id DESC').all(u.id), bookings: db.prepare('SELECT id, ref, appliance_type, status, created_at FROM repair_bookings WHERE user_id = ? ORDER BY id DESC').all(u.id) });
}));
r.patch('/customers/:id', requirePerm('customers'), ah(async (req, res) => {
  const d = parse(z.object({ is_active: z.boolean() }), req.body);
  db.prepare("UPDATE users SET is_active = ? WHERE id = ? AND role = 'customer'").run(d.is_active ? 1 : 0, req.params.id);
  audit(req, d.is_active ? 'enable' : 'disable', 'customer', req.params.id);
  res.json({ ok: true });
}));

r.get('/users', requirePerm('users'), (_req, res) => res.json(db.prepare("SELECT id, name, email, phone, role, is_active, last_login_at, created_at FROM users WHERE role IN ('admin','staff') ORDER BY role, name").all()));
r.post('/users', requirePerm('users'), ah(async (req, res) => {
  const { role } = parse(z.object({ role: z.enum(['admin', 'staff']) }), req.body);
  const id = await upsertUser(req, role);
  audit(req, 'create', 'staff_user', id, { role });
  res.status(201).json({ id });
}));
r.put('/users/:id', requirePerm('users'), ah(async (req, res) => {
  const { role } = parse(z.object({ role: z.enum(['admin', 'staff']) }), req.body);
  const u = db.prepare("SELECT * FROM users WHERE id = ? AND role IN ('admin','staff')").get(req.params.id);
  if (!u) throw new HttpError(404, 'User not found');
  if (u.id === req.user.id && (role !== 'admin' || req.body.is_active === false)) throw new HttpError(400, 'You cannot demote or disable your own account');
  await upsertUser(req, role, u.id);
  db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, u.id);
  audit(req, 'update', 'staff_user', u.id, { role });
  res.json({ ok: true });
}));
r.get('/roles', requirePerm('users'), (_req, res) => res.json({ roles: db.prepare('SELECT * FROM roles').all().map(x => ({ ...x, permissions: json(x.permissions, []) })), permissions: PERMISSIONS }));
r.put('/roles/:name', requirePerm('users'), ah(async (req, res) => {
  if (req.params.name !== 'staff') throw new HttpError(400, 'Only the Staff role permissions are editable (Admin has full access; Technician uses the technician portal).');
  const d = parse(z.object({ permissions: z.array(z.enum(PERMISSIONS)) }), req.body);
  db.prepare('UPDATE roles SET permissions = ? WHERE name = ?').run(JSON.stringify(d.permissions.filter(p => !['users', 'settings', 'audit'].includes(p))), 'staff');
  audit(req, 'update', 'role', 'staff', d);
  res.json({ ok: true });
}));

// ---- reviews, support, notifications ----------------------------------------
r.get('/reviews', requirePerm('reviews'), (_req, res) => res.json(db.prepare('SELECT r.*, p.name product_name FROM reviews r LEFT JOIN products p ON p.id = r.product_id ORDER BY r.id DESC').all()));
r.patch('/reviews/:id', requirePerm('reviews'), ah(async (req, res) => {
  const d = parse(z.object({ status: z.enum(['pending', 'approved', 'rejected']) }), req.body);
  db.prepare('UPDATE reviews SET status = ? WHERE id = ?').run(d.status, req.params.id);
  audit(req, 'moderate', 'review', req.params.id, d);
  res.json({ ok: true });
}));
r.post('/testimonials', requirePerm('reviews'), ah(async (req, res) => {
  // Store a genuine customer testimonial received offline (e.g. by phone/WhatsApp).
  const d = parse(z.object({ author_name: z.string().trim().min(2).max(80), rating: z.coerce.number().int().min(1).max(5), title: optStr(80), comment: z.string().trim().min(10).max(1000) }), req.body);
  db.prepare("INSERT INTO reviews(author_name, rating, title, comment, status) VALUES (?,?,?,?, 'approved')").run(d.author_name, d.rating, d.title, d.comment);
  audit(req, 'create', 'testimonial', null, d);
  res.status(201).json({ ok: true });
}));
r.delete('/reviews/:id', requirePerm('reviews'), (req, res) => { db.prepare('DELETE FROM reviews WHERE id = ?').run(req.params.id); audit(req, 'delete', 'review', req.params.id); res.json({ ok: true }); });

r.get('/support', requirePerm('support'), (_req, res) => res.json(db.prepare('SELECT * FROM support_requests ORDER BY id DESC LIMIT 300').all()));
r.patch('/support/:id', requirePerm('support'), ah(async (req, res) => {
  const d = parse(z.object({ status: z.enum(['open', 'answered', 'closed']), reply: optStr(2000) }), req.body);
  const s = db.prepare('SELECT * FROM support_requests WHERE id = ?').get(req.params.id);
  if (!s) throw new HttpError(404, 'Request not found');
  db.prepare('UPDATE support_requests SET status = ?, reply = COALESCE(?, reply), updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(d.status, d.reply, s.id);
  if (d.reply) await notifyUser(s.user_id, 'support', `Reply to ${s.ref}`, d.reply, '/account/support', s.email);
  res.json({ ok: true });
}));

r.get('/notifications', requirePerm('notifications'), (_req, res) => res.json(db.prepare("SELECT * FROM notifications WHERE audience = 'staff' ORDER BY id DESC LIMIT 100").all()));
r.post('/notifications/read', requirePerm('notifications'), (_req, res) => { db.prepare("UPDATE notifications SET read_at = CURRENT_TIMESTAMP WHERE audience = 'staff' AND read_at IS NULL").run(); res.json({ ok: true }); });

// ---- media library ------------------------------------------------------------
r.get('/media', requirePerm('media'), (_req, res) => {
  const uploads = db.prepare('SELECT * FROM media ORDER BY id DESC LIMIT 300').all();
  res.json({ uploads, library: siteLibrary() });
});
r.post('/media', requirePerm('media'), upload.array('files', 10), ah(async (req, res) => {
  if (!req.files?.length) throw new HttpError(400, 'Choose at least one image');
  const out = [];
  for (const f of req.files) out.push(await saveImage(f, (req.body.folder || 'library'), req.user.id));
  audit(req, 'upload', 'media', null, { count: out.length });
  res.status(201).json(out);
}));
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../db.js';
function siteLibrary() {
  const dir = path.join(ROOT, '..', 'client', 'public', 'assets');
  const read = f => { try { return JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch { return []; } };
  return [...read('generated.json'), ...read('credits.json')];
}

// ---- reports ------------------------------------------------------------------
r.get('/reports', requirePerm('reports'), (req, res) => {
  const months = Math.min(Number(req.query.months) || 6, 24);
  const since = `-${months} months`;
  res.json({
    sales_by_month: db.prepare(`SELECT strftime('%Y-%m', created_at) month, COUNT(*) orders, SUM(total) gross,
      SUM(CASE WHEN payment_status = 'paid' THEN total ELSE 0 END) paid FROM orders WHERE status != 'Cancelled' AND is_demo = 0 AND created_at >= date('now', ?) GROUP BY month ORDER BY month`).all(since),
    sales_by_category: db.prepare(`SELECT c.name category, SUM(oi.qty) units, SUM(oi.qty * oi.price) amount FROM order_items oi JOIN orders o ON o.id = oi.order_id
      JOIN products p ON p.id = oi.product_id JOIN categories c ON c.id = p.category_id WHERE o.status != 'Cancelled' AND o.is_demo = 0 AND o.created_at >= date('now', ?) GROUP BY c.id`).all(since),
    bookings_by_month: db.prepare(`SELECT strftime('%Y-%m', created_at) month, COUNT(*) bookings, SUM(status = 'completed') completed, SUM(status = 'cancelled') cancelled,
      SUM(CASE WHEN payment_status = 'paid' THEN COALESCE(final_amount,0) ELSE 0 END) service_revenue FROM repair_bookings WHERE created_at >= date('now', ?) GROUP BY month ORDER BY month`).all(since),
    bookings_by_appliance: db.prepare(`SELECT appliance_type, COUNT(*) bookings, SUM(status = 'completed') completed FROM repair_bookings WHERE created_at >= date('now', ?) GROUP BY appliance_type`).all(since),
    technician_performance: db.prepare(`SELECT u.name, COUNT(b.id) assigned, SUM(b.status = 'completed') completed FROM users u JOIN technicians t ON t.user_id = u.id
      LEFT JOIN repair_bookings b ON b.technician_id = u.id AND b.created_at >= date('now', ?) GROUP BY u.id ORDER BY completed DESC`).all(since),
  });
});

// ---- settings & audit -----------------------------------------------------------
const SETTING_KEYS = ['company', 'hero', 'social', 'delivery', 'whatsapp', 'business_verified', 'allow_demo_orders', 'payment_note', 'home_sections'];
r.get('/settings', requirePerm('content'), (req, res) => res.json({
  values: Object.fromEntries(SETTING_KEYS.map(k => [k, getSetting(k)])), integrations: integrationStatus(), can_edit_settings: can(req, 'settings'),
}));
r.put('/settings/:key', ah(async (req, res, next) => {
  const key = req.params.key;
  if (!SETTING_KEYS.includes(key)) throw new HttpError(404, 'Unknown setting');
  const perm = ['company', 'hero', 'social', 'home_sections'].includes(key) ? 'content' : 'settings';
  if (!can(req, perm)) throw new HttpError(403, `Missing permission: ${perm}`);
  const schemas = {
    company: z.object({ name: z.string().max(80), tagline: z.string().max(160).optional(), phone: z.string().max(30), email: z.string().max(120), address: z.string().max(300), hours: z.string().max(120).optional(), gstin: z.string().max(20).optional(), map_url: z.string().max(400).optional(), is_placeholder: z.boolean().default(false) }),
    hero: z.object({ headline: z.string().max(120), subtext: z.string().max(300), image: z.string().max(300) }),
    social: z.record(z.string(), z.string().max(300)),
    delivery: z.object({ fee: z.coerce.number().int().min(0), free_above: z.coerce.number().int().min(0).nullable(), info: z.string().max(400) }),
    whatsapp: z.object({ number: z.string().regex(/^\d{10,13}$/).or(z.literal('')), message: z.string().max(200) }),
    business_verified: z.boolean(),
    allow_demo_orders: z.boolean(),
    payment_note: z.string().max(300),
    home_sections: z.record(z.string(), z.boolean()),
  };
  const scalar = ['business_verified', 'allow_demo_orders', 'payment_note'].includes(key);
  const value = parse(schemas[key], scalar ? req.body?.value : req.body);
  setSetting(key, value);
  audit(req, 'update', 'setting', key, value);
  res.json({ ok: true, value });
}));
r.get('/audit', requirePerm('audit'), (_req, res) => res.json(db.prepare('SELECT a.*, u.name actor_name FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_id ORDER BY a.id DESC LIMIT 300').all()));

export default r;
