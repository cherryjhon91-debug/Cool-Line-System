import { Router } from 'express';
import { z } from 'zod';
import { db, json, getSetting } from '../db.js';
import { ah, parse, HttpError, makeRef, inr } from '../util.js';
import { requireAuth } from '../auth.js';
import { PRODUCT_SELECT, serializeProduct, evaluateCoupon, assertPurchasable, isServiceable } from '../catalog.js';
import { publicBooking } from './public.js';
import { notifyStaff } from '../services/notify.js';

const r = Router();
r.use(requireAuth);

// ---- profile -------------------------------------------------------------------
r.get('/profile', (req, res) => {
  const u = db.prepare('SELECT id, name, email, phone, role, created_at FROM users WHERE id = ?').get(req.user.id);
  const p = db.prepare('SELECT alt_phone, marketing_opt_in FROM customer_profiles WHERE user_id = ?').get(req.user.id) || {};
  res.json({ ...u, ...p });
});
r.put('/profile', ah(async (req, res) => {
  const b = parse(z.object({ name: z.string().trim().min(2).max(80), alt_phone: z.string().trim().regex(/^\d{10}$/).optional().or(z.literal('')), marketing_opt_in: z.boolean().optional() }), req.body);
  db.prepare('UPDATE users SET name = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(b.name, req.user.id);
  db.prepare('INSERT INTO customer_profiles(user_id, alt_phone, marketing_opt_in) VALUES (?,?,?) ON CONFLICT(user_id) DO UPDATE SET alt_phone = excluded.alt_phone, marketing_opt_in = excluded.marketing_opt_in')
    .run(req.user.id, b.alt_phone || null, b.marketing_opt_in ? 1 : 0);
  res.json({ ok: true });
}));

// ---- addresses -----------------------------------------------------------------
const addressSchema = z.object({
  label: z.string().trim().max(30).default('Home'), name: z.string().trim().min(2).max(80),
  phone: z.string().trim().regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit mobile number'),
  line1: z.string().trim().min(3).max(160), line2: z.string().trim().max(160).optional().or(z.literal('')),
  landmark: z.string().trim().max(100).optional().or(z.literal('')), area: z.string().trim().max(80).optional().or(z.literal('')),
  city: z.string().trim().min(2).max(60).default('Hyderabad'), state: z.string().trim().min(2).max(60).default('Telangana'),
  pincode: z.string().trim().regex(/^\d{6}$/, 'Enter a 6-digit PIN code'),
  lat: z.coerce.number().min(-90).max(90).optional().nullable(), lng: z.coerce.number().min(-180).max(180).optional().nullable(),
  is_default: z.boolean().optional(),
});
const addrList = uid => db.prepare('SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC, id DESC').all(uid).map(a => ({ ...a, serviceable: isServiceable(a.pincode) }));
r.get('/addresses', (req, res) => res.json(addrList(req.user.id)));
function saveAddress(req, id) {
  const b = parse(addressSchema, req.body);
  db.transaction(() => {
    const isFirst = !db.prepare('SELECT 1 FROM addresses WHERE user_id = ?').get(req.user.id);
    const makeDefault = b.is_default || isFirst;
    if (makeDefault) db.prepare('UPDATE addresses SET is_default = 0 WHERE user_id = ?').run(req.user.id);
    const vals = [b.label, b.name, b.phone, b.line1, b.line2 || null, b.landmark || null, b.area || null, b.city, b.state, b.pincode, b.lat ?? null, b.lng ?? null, makeDefault ? 1 : 0];
    if (id) {
      const ch = db.prepare('UPDATE addresses SET label=?, name=?, phone=?, line1=?, line2=?, landmark=?, area=?, city=?, state=?, pincode=?, lat=?, lng=?, is_default=? WHERE id = ? AND user_id = ?').run(...vals, id, req.user.id).changes;
      if (!ch) throw new HttpError(404, 'Address not found');
    } else db.prepare('INSERT INTO addresses(label, name, phone, line1, line2, landmark, area, city, state, pincode, lat, lng, is_default, user_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(...vals, req.user.id);
  })();
}
r.post('/addresses', ah(async (req, res) => { saveAddress(req); res.status(201).json(addrList(req.user.id)); }));
r.put('/addresses/:id', ah(async (req, res) => { saveAddress(req, req.params.id); res.json(addrList(req.user.id)); }));
r.delete('/addresses/:id', (req, res) => { db.prepare('DELETE FROM addresses WHERE id = ? AND user_id = ?').run(req.params.id, req.user.id); res.json(addrList(req.user.id)); });

// ---- cart ----------------------------------------------------------------------
function cartId(uid) {
  db.prepare('INSERT OR IGNORE INTO carts(user_id) VALUES (?)').run(uid);
  return db.prepare('SELECT id, coupon_code FROM carts WHERE user_id = ?').get(uid);
}
export function buildCart(uid) {
  const cart = cartId(uid);
  const rows = db.prepare(`${PRODUCT_SELECT} JOIN cart_items ci ON ci.product_id = p.id WHERE ci.cart_id = ? ORDER BY ci.added_at`).all(cart.id);
  const qty = Object.fromEntries(db.prepare('SELECT product_id, qty FROM cart_items WHERE cart_id = ?').all(cart.id).map(x => [x.product_id, x.qty]));
  const items = rows.map(p => {
    const prod = serializeProduct(p);
    let problem = null;
    try { assertPurchasable(p, qty[p.id]); } catch (e) { problem = e.message; }
    return { product: prod, qty: qty[p.id], line_total: prod.price * qty[p.id], problem };
  });
  const subtotal = items.reduce((s, i) => s + i.line_total, 0);
  let discount = 0, coupon = null, couponError = null;
  if (cart.coupon_code) {
    try { const c = evaluateCoupon(cart.coupon_code, subtotal); discount = c.discount; coupon = { code: c.coupon.code, description: c.coupon.description }; }
    catch (e) { couponError = e.message; }
  }
  const delivery = getSetting('delivery', {});
  const delivery_fee = items.length && subtotal - discount < (delivery.free_above ?? Infinity) ? (delivery.fee ?? 0) : 0;
  return { items, count: items.reduce((s, i) => s + i.qty, 0), subtotal, discount, delivery_fee, total: subtotal - discount + delivery_fee, coupon, coupon_error: couponError, coupon_code: cart.coupon_code };
}
r.get('/cart', (req, res) => res.json(buildCart(req.user.id)));
r.post('/cart/items', ah(async (req, res) => {
  const b = parse(z.object({ product_id: z.coerce.number().int().positive(), qty: z.coerce.number().int().min(1).max(10).default(1) }), req.body);
  const p = db.prepare(`${PRODUCT_SELECT} WHERE p.id = ?`).get(b.product_id);
  const cart = cartId(req.user.id);
  const existing = db.prepare('SELECT qty FROM cart_items WHERE cart_id = ? AND product_id = ?').get(cart.id, b.product_id)?.qty || 0;
  assertPurchasable(p, existing + b.qty);
  db.prepare('INSERT INTO cart_items(cart_id, product_id, qty) VALUES (?,?,?) ON CONFLICT(cart_id, product_id) DO UPDATE SET qty = qty + excluded.qty').run(cart.id, b.product_id, b.qty);
  res.status(201).json(buildCart(req.user.id));
}));
r.patch('/cart/items/:productId', ah(async (req, res) => {
  const { qty } = parse(z.object({ qty: z.coerce.number().int().min(1).max(10) }), req.body);
  const p = db.prepare(`${PRODUCT_SELECT} WHERE p.id = ?`).get(req.params.productId);
  assertPurchasable(p, qty);
  db.prepare('UPDATE cart_items SET qty = ? WHERE cart_id = ? AND product_id = ?').run(qty, cartId(req.user.id).id, req.params.productId);
  res.json(buildCart(req.user.id));
}));
r.delete('/cart/items/:productId', (req, res) => {
  db.prepare('DELETE FROM cart_items WHERE cart_id = ? AND product_id = ?').run(cartId(req.user.id).id, req.params.productId);
  res.json(buildCart(req.user.id));
});
r.post('/cart/coupon', ah(async (req, res) => {
  const { code } = parse(z.object({ code: z.string().trim().max(30) }), req.body);
  const cart = cartId(req.user.id);
  if (code) evaluateCoupon(code, buildCart(req.user.id).subtotal); // throws a friendly error if not applicable
  db.prepare('UPDATE carts SET coupon_code = ? WHERE id = ?').run(code || null, cart.id);
  res.json(buildCart(req.user.id));
}));

// ---- wishlist --------------------------------------------------------------------
r.get('/wishlist', (req, res) => res.json(db.prepare(`${PRODUCT_SELECT} JOIN wishlists w ON w.product_id = p.id WHERE w.user_id = ? AND p.status != 'hidden' ORDER BY w.created_at DESC`).all(req.user.id).map(p => serializeProduct(p))));
r.post('/wishlist/:productId', (req, res) => {
  if (!db.prepare('SELECT 1 FROM products WHERE id = ?').get(req.params.productId)) return res.status(404).json({ error: 'Product not found' });
  db.prepare('INSERT OR IGNORE INTO wishlists(user_id, product_id) VALUES (?,?)').run(req.user.id, req.params.productId);
  res.status(201).json({ ok: true });
});
r.delete('/wishlist/:productId', (req, res) => { db.prepare('DELETE FROM wishlists WHERE user_id = ? AND product_id = ?').run(req.user.id, req.params.productId); res.json({ ok: true }); });

// ---- orders --------------------------------------------------------------------
export function orderDetail(o) {
  return {
    ...o, shipping_address: json(o.shipping_address, {}),
    items: db.prepare('SELECT product_id, name, brand, model, image, price, qty FROM order_items WHERE order_id = ?').all(o.id),
    history: db.prepare('SELECT status, note, created_at FROM order_status_history WHERE order_id = ? ORDER BY id').all(o.id),
    payments: db.prepare('SELECT provider, provider_payment_id, amount, status, failure_reason, created_at FROM payments WHERE order_id = ? ORDER BY id').all(o.id),
  };
}
r.get('/orders', (req, res) => res.json(db.prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC').all(req.user.id).map(orderDetail)));
r.get('/orders/:ref', ah(async (req, res) => {
  const o = db.prepare('SELECT * FROM orders WHERE ref = ? AND user_id = ?').get(req.params.ref, req.user.id);
  if (!o) throw new HttpError(404, 'Order not found');
  res.json(orderDetail(o));
}));
r.post('/orders/:ref/cancel', ah(async (req, res) => {
  const o = db.prepare('SELECT * FROM orders WHERE ref = ? AND user_id = ?').get(req.params.ref, req.user.id);
  if (!o) throw new HttpError(404, 'Order not found');
  if (!['Placed', 'Confirmed'].includes(o.status)) throw new HttpError(409, 'This order can no longer be cancelled online. Please contact support.');
  cancelOrder(o, req.user.id, 'Cancelled by customer');
  await notifyStaff('order', `Order ${o.ref} cancelled by customer`, o.payment_status === 'paid' ? 'Paid order — refund required' : '', `/admin/orders/${o.id}`);
  res.json(orderDetail(db.prepare('SELECT * FROM orders WHERE id = ?').get(o.id)));
}));

/** Cancel an order and return its stock. Paid orders become refund_pending for admin action. */
export function cancelOrder(o, actorId, note) {
  db.transaction(() => {
    for (const it of db.prepare('SELECT product_id, qty FROM order_items WHERE order_id = ?').all(o.id)) {
      if (!it.product_id) continue;
      db.prepare('UPDATE inventory SET stock = stock + ?, updated_at = CURRENT_TIMESTAMP WHERE product_id = ?').run(it.qty, it.product_id);
      db.prepare("UPDATE products SET status = 'available', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND status IN ('reserved','sold')").run(it.product_id);
    }
    const pay = o.payment_status === 'paid' ? 'refund_pending' : (o.payment_status === 'pending' ? 'cancelled' : o.payment_status);
    db.prepare("UPDATE orders SET status = 'Cancelled', payment_status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(pay, o.id);
    db.prepare('INSERT INTO order_status_history(order_id, status, note, actor_id) VALUES (?,?,?,?)').run(o.id, 'Cancelled', note, actorId);
  })();
}

/** Printable HTML invoice (browser "Save as PDF"). */
r.get('/orders/:ref/invoice', ah(async (req, res) => {
  const o = db.prepare('SELECT * FROM orders WHERE ref = ? AND user_id = ?').get(req.params.ref, req.user.id);
  if (!o) throw new HttpError(404, 'Order not found');
  res.type('html').send(renderInvoice(orderDetail(o)));
}));

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export function renderInvoice(o) {
  const c = getSetting('company', {}), a = o.shipping_address;
  const rows = o.items.map(i => `<tr><td>${esc(i.name)}<br><small>${esc(i.brand)} ${esc(i.model || '')}</small></td><td>${i.qty}</td><td>${inr(i.price)}</td><td>${inr(i.price * i.qty)}</td></tr>`).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>Invoice ${esc(o.ref)}</title><style>body{font:14px/1.5 system-ui,sans-serif;color:#111;max-width:760px;margin:30px auto;padding:0 20px}h1{font-size:22px;margin:0}table{width:100%;border-collapse:collapse;margin:20px 0}td,th{border-bottom:1px solid #ddd;padding:8px;text-align:left}th:last-child,td:last-child{text-align:right}.tot td{border:0}.muted{color:#666;font-size:12px}.flag{background:#fff4d6;border:1px solid #e6c46a;padding:8px;border-radius:6px;font-size:12px}@media print{button{display:none}}</style></head><body>
<button onclick="print()">Print / Save as PDF</button>
${o.is_demo ? '<p class="flag">DEMO ORDER — created from demo listings while the store is in demo mode. Not a real sale.</p>' : ''}
<h1>${esc(c.name || 'Cool Line System')}</h1><div class="muted">${esc(c.address || '')}<br>${esc(c.phone || '')} · ${esc(c.email || '')}${c.gstin ? `<br>GSTIN: ${esc(c.gstin)}` : ''}</div>
<h2>Invoice / Order summary</h2><div>Order <b>${esc(o.ref)}</b> · ${esc(o.created_at)} UTC<br>Payment: ${esc(o.payment_method.toUpperCase())} — ${esc(o.payment_status)}</div>
<p><b>Ship to</b><br>${esc(a.name)}, ${esc(a.phone)}<br>${esc(a.line1)} ${esc(a.line2 || '')}<br>${esc(a.area || '')} ${esc(a.city)} ${esc(a.pincode)}</p>
<table><tr><th>Item</th><th>Qty</th><th>Price</th><th>Amount</th></tr>${rows}
<tr class="tot"><td colspan="3">Subtotal</td><td>${inr(o.subtotal)}</td></tr>${o.discount ? `<tr class="tot"><td colspan="3">Discount (${esc(o.coupon_code)})</td><td>-${inr(o.discount)}</td></tr>` : ''}
<tr class="tot"><td colspan="3">Delivery</td><td>${inr(o.delivery_fee)}</td></tr><tr class="tot"><td colspan="3"><b>Total</b></td><td><b>${inr(o.total)}</b></td></tr></table>
<p class="muted">${c.gstin ? '' : 'This is an order summary, not a GST tax invoice. Configure GSTIN in admin settings to issue tax invoices.'}</p></body></html>`;
}

// ---- bookings, payments, support, notifications --------------------------------
r.get('/bookings', (req, res) => res.json(db.prepare('SELECT * FROM repair_bookings WHERE user_id = ? ORDER BY id DESC').all(req.user.id).map(publicBooking)));
r.get('/payments', (req, res) => res.json(db.prepare(`
  SELECT p.provider, p.provider_payment_id, p.amount, p.status, p.failure_reason, p.created_at, o.ref AS order_ref, b.ref AS booking_ref
  FROM payments p LEFT JOIN orders o ON o.id = p.order_id LEFT JOIN repair_bookings b ON b.id = p.booking_id
  WHERE o.user_id = ? OR b.user_id = ? ORDER BY p.id DESC`).all(req.user.id, req.user.id)));
r.get('/support', (req, res) => res.json(db.prepare('SELECT * FROM support_requests WHERE user_id = ? ORDER BY id DESC').all(req.user.id)));
r.post('/support', ah(async (req, res) => {
  const b = parse(z.object({ subject: z.string().trim().min(3).max(120), message: z.string().trim().min(10).max(2000) }), req.body);
  const ref = makeRef('CLS-S', 'support_requests');
  db.prepare('INSERT INTO support_requests(ref, user_id, name, phone, email, subject, message) VALUES (?,?,?,?,?,?,?)').run(ref, req.user.id, req.user.name, req.user.phone, req.user.email, b.subject, b.message);
  await notifyStaff('support', `Support request ${ref}`, b.subject, '/admin/support');
  res.status(201).json({ ref });
}));
r.get('/notifications', (req, res) => res.json(db.prepare("SELECT * FROM notifications WHERE audience = 'user' AND user_id = ? ORDER BY id DESC LIMIT 50").all(req.user.id)));
r.post('/notifications/read', (req, res) => { db.prepare("UPDATE notifications SET read_at = CURRENT_TIMESTAMP WHERE audience = 'user' AND user_id = ? AND read_at IS NULL").run(req.user.id); res.json({ ok: true }); });

export default r;
