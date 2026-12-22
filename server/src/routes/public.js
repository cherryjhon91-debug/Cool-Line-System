import { Router } from 'express';
import { z } from 'zod';
import rateLimit from 'express-rate-limit';
import { db, json, getSetting } from '../db.js';
import { ah, parse, HttpError, makeRef } from '../util.js';
import { PRODUCT_SELECT, serializeProduct, getProduct, isServiceable, APPLIANCE_LABEL, CONDITIONS } from '../catalog.js';
import { upload, saveImage } from '../services/uploads.js';
import { notifyStaff, notifyUser, integrationStatus } from '../services/notify.js';
import { razorpayEnabled } from '../services/razorpay.js';

const r = Router();
const bookingLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 15, standardHeaders: 'draft-7', legacyHeaders: false, message: { error: 'Too many requests. Please try again later.' } });

// ---- site configuration ----------------------------------------------------
const PUBLIC_SETTING_KEYS = ['company', 'hero', 'social', 'home_sections', 'business_verified', 'delivery', 'payment_note', 'whatsapp'];
r.get('/site', ah(async (_req, res) => {
  const settings = Object.fromEntries(PUBLIC_SETTING_KEYS.map(k => [k, getSetting(k)]));
  const integ = integrationStatus();
  res.json({
    settings,
    categories: db.prepare('SELECT id, slug, name, appliance_type, description, image FROM categories WHERE is_active = 1 ORDER BY sort, id').all(),
    banners: db.prepare('SELECT id, title, subtitle, image, link, placement FROM banners WHERE is_active = 1 ORDER BY sort, id').all(),
    seo: db.prepare('SELECT path, title, description, og_image FROM seo_pages').all(),
    integrations: { razorpay: razorpayEnabled(), email: integ.email, sms: integ.sms, maps: integ.maps },
    razorpayKeyId: razorpayEnabled() ? process.env.RAZORPAY_KEY_ID : null,
  });
}));

r.get('/service-areas', (_req, res) => res.json(db.prepare('SELECT pincode, area, city FROM service_areas WHERE is_active = 1 ORDER BY area').all()));
r.get('/service-areas/check/:pincode', (req, res) => {
  const a = db.prepare('SELECT pincode, area, city FROM service_areas WHERE pincode = ? AND is_active = 1').get(req.params.pincode.trim());
  res.json({ serviceable: !!a, area: a || null });
});
r.get('/repair-charges', (req, res) => {
  const rows = db.prepare('SELECT id, appliance_type, service, price_from, notes FROM repair_charges WHERE is_active = 1 AND (? IS NULL OR appliance_type = ?) ORDER BY sort, id')
    .all(req.query.type || null, req.query.type || null);
  res.json(rows);
});
r.get('/booking-statuses', (_req, res) => res.json(db.prepare('SELECT code, label, sort, is_terminal FROM booking_statuses WHERE is_active = 1 ORDER BY sort').all()));
r.get('/testimonials', (_req, res) => res.json(db.prepare(
  "SELECT id, author_name, rating, title, comment, is_demo, created_at FROM reviews WHERE product_id IS NULL AND status = 'approved' ORDER BY is_demo, created_at DESC LIMIT 12").all()));

// ---- catalogue ---------------------------------------------------------------
const list = v => v == null || v === '' ? [] : (Array.isArray(v) ? v : String(v).split(',')).map(s => s.trim()).filter(Boolean);

r.get('/products', ah(async (req, res) => {
  const q = req.query, where = ["p.status != 'hidden'", 'c.is_active = 1'], args = [];
  if (q.category) { where.push('c.slug = ?'); args.push(q.category); }
  if (q.type) { where.push('c.appliance_type = ?'); args.push(q.type); }
  const inList = (col, vals) => { if (vals.length) { where.push(`${col} IN (${vals.map(() => '?').join(',')})`); args.push(...vals); } };
  inList('p.brand', list(q.brand)); inList('p.condition', list(q.condition)); inList('p.subtype', list(q.subtype)); inList('p.location', list(q.location));
  if (q.min_price) { where.push('p.price >= ?'); args.push(Number(q.min_price)); }
  if (q.max_price) { where.push('p.price <= ?'); args.push(Number(q.max_price)); }
  if (q.min_capacity) { where.push('p.capacity_value >= ?'); args.push(Number(q.min_capacity)); }
  if (q.max_capacity) { where.push('p.capacity_value <= ?'); args.push(Number(q.max_capacity)); }
  const availability = q.availability || 'available';
  if (availability === 'available') where.push("p.status = 'available' AND COALESCE(i.stock,0) > 0");
  else if (availability === 'sold') where.push("p.status = 'sold'");
  if (q.featured) where.push('p.is_featured = 1');
  if (q.search) { where.push('(p.name LIKE ? OR p.brand LIKE ? OR p.model LIKE ? OR p.subtype LIKE ?)'); args.push(...Array(4).fill(`%${q.search}%`)); }
  const order = { price_asc: 'p.price ASC', price_desc: 'p.price DESC', newest: 'p.created_at DESC' }[q.sort] || 'p.is_featured DESC, p.created_at DESC';
  const limit = Math.min(Number(q.limit) || 24, 60), page = Math.max(Number(q.page) || 1, 1);
  const base = `${PRODUCT_SELECT} WHERE ${where.join(' AND ')}`;
  const total = db.prepare(`SELECT COUNT(*) n FROM (${base})`).get(...args).n;
  const rows = db.prepare(`${base} ORDER BY ${order} LIMIT ? OFFSET ?`).all(...args, limit, (page - 1) * limit);
  res.json({ items: rows.map(p => serializeProduct(p)), total, page, pages: Math.ceil(total / limit) });
}));

/** Facet values for filters, scoped to a category or appliance type. */
r.get('/products/facets', (req, res) => {
  const w = ["p.status != 'hidden'"], a = [];
  if (req.query.category) { w.push('c.slug = ?'); a.push(req.query.category); }
  if (req.query.type) { w.push('c.appliance_type = ?'); a.push(req.query.type); }
  const from = `FROM products p JOIN categories c ON c.id = p.category_id WHERE ${w.join(' AND ')}`;
  const distinct = col => db.prepare(`SELECT DISTINCT ${col} v ${from} AND ${col} IS NOT NULL AND ${col} != '' ORDER BY v`).all(...a).map(x => x.v);
  const range = db.prepare(`SELECT MIN(price) min_price, MAX(price) max_price, MIN(capacity_value) min_cap, MAX(capacity_value) max_cap ${from}`).get(...a);
  res.json({ brands: distinct('p.brand'), subtypes: distinct('p.subtype'), locations: distinct('p.location'), conditions: CONDITIONS, ...range });
});

r.get('/products/:slug', ah(async (req, res) => {
  const p = getProduct(req.params.slug);
  if (!p) throw new HttpError(404, 'Product not found');
  const related = db.prepare(`${PRODUCT_SELECT} WHERE c.id = ? AND p.id != ? AND p.status = 'available' ORDER BY p.is_featured DESC, p.created_at DESC LIMIT 4`).all(p.category.id, p.id).map(x => serializeProduct(x));
  const reviews = db.prepare("SELECT id, author_name, rating, title, comment, created_at FROM reviews WHERE product_id = ? AND status = 'approved' AND is_demo = 0 ORDER BY created_at DESC LIMIT 20").all(p.id);
  res.json({ product: p, related, reviews });
}));

r.post('/products/:id/reviews', ah(async (req, res) => {
  if (!req.user) throw new HttpError(401, 'Please sign in to write a review');
  const b = parse(z.object({ rating: z.coerce.number().int().min(1).max(5), title: z.string().max(80).optional(), comment: z.string().min(10).max(1000) }), req.body);
  const p = db.prepare('SELECT id FROM products WHERE id = ?').get(req.params.id);
  if (!p) throw new HttpError(404, 'Product not found');
  // Only buyers of this product may review it (genuine reviews only).
  const bought = db.prepare("SELECT 1 FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE o.user_id = ? AND oi.product_id = ? AND o.status = 'Delivered'").get(req.user.id, p.id);
  if (!bought) throw new HttpError(403, 'Reviews can be written after your order of this product is delivered');
  db.prepare('INSERT INTO reviews(user_id, product_id, author_name, rating, title, comment) VALUES (?,?,?,?,?,?)').run(req.user.id, p.id, req.user.name, b.rating, b.title || null, b.comment);
  await notifyStaff('review', 'New product review awaiting moderation', `${req.user.name} rated ${b.rating}/5`, '/admin/reviews');
  res.status(201).json({ message: 'Thank you! Your review will appear after moderation.' });
}));

// ---- repair bookings ---------------------------------------------------------
const bookingSchema = z.object({
  name: z.string().trim().min(2).max(80),
  phone: z.string().trim().regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit Indian mobile number'),
  email: z.string().trim().email().max(120).optional().or(z.literal('')),
  appliance_type: z.enum(['washing-machine', 'refrigerator', 'air-conditioner']),
  brand: z.string().trim().max(60).optional(),
  model: z.string().trim().max(60).optional(),
  problem: z.string().trim().min(10, 'Please describe the problem in a few words').max(1500),
  address: z.string().trim().min(10).max(400),
  pincode: z.string().trim().regex(/^\d{6}$/, 'Enter a 6-digit PIN code'),
  preferred_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal('')),
  preferred_time: z.enum(['', '09:00-12:00', '12:00-15:00', '15:00-18:00', '18:00-20:00']).optional(),
});

r.post('/bookings', bookingLimiter, upload.single('photo'), ah(async (req, res) => {
  const b = parse(bookingSchema, req.body);
  if (!isServiceable(b.pincode)) throw new HttpError(422, `Sorry, we do not currently service PIN code ${b.pincode}. Please contact us to check availability.`, { pincode: ['Outside our service area'] });
  if (b.preferred_date && b.preferred_date < new Date().toISOString().slice(0, 10)) throw new HttpError(400, 'Preferred date cannot be in the past', { preferred_date: ['Choose today or a later date'] });
  const photo = req.file ? (await saveImage(req.file, 'bookings', req.user?.id)).url : null;
  const ref = makeRef('CLS-R', 'repair_bookings');
  const initial = db.prepare('SELECT code FROM booking_statuses WHERE is_active = 1 ORDER BY sort LIMIT 1').get()?.code || 'new';
  const id = db.transaction(() => {
    const info = db.prepare(`INSERT INTO repair_bookings(ref, user_id, name, phone, email, appliance_type, brand, model, problem, address, pincode, preferred_date, preferred_time, photo_url, status)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(ref, req.user?.id ?? null, b.name, b.phone, b.email || null, b.appliance_type, b.brand || null, b.model || null, b.problem, b.address, b.pincode, b.preferred_date || null, b.preferred_time || null, photo, initial);
    db.prepare('INSERT INTO booking_status_history(booking_id, status, note, actor_id, actor_role) VALUES (?,?,?,?,?)').run(info.lastInsertRowid, initial, 'Booking submitted by customer', req.user?.id ?? null, req.user?.role ?? 'guest');
    return info.lastInsertRowid;
  })();
  await notifyStaff('booking', `New repair booking ${ref}`, `${APPLIANCE_LABEL[b.appliance_type]} · ${b.name} · ${b.pincode}`, `/admin/bookings/${id}`);
  await notifyUser(req.user?.id, 'booking', `Booking ${ref} received`, 'We will review your request and contact you to confirm the visit.', `/account/bookings`, b.email);
  res.status(201).json({ ref, status: initial, message: 'Service request received' });
}));

/** Public tracking: reference + phone number must both match. */
r.get('/bookings/track', ah(async (req, res) => {
  const { ref, phone } = parse(z.object({ ref: z.string().trim().min(5).max(20), phone: z.string().trim().regex(/^\d{10}$/) }), req.query);
  const b = db.prepare('SELECT * FROM repair_bookings WHERE ref = ? AND phone = ?').get(ref.toUpperCase(), phone);
  if (!b) throw new HttpError(404, 'No booking found for that reference and mobile number');
  res.json(publicBooking(b));
}));

export function publicBooking(b) {
  const statuses = db.prepare('SELECT code, label, sort, is_terminal FROM booking_statuses WHERE is_active = 1 ORDER BY sort').all();
  const label = code => statuses.find(s => s.code === code)?.label || code;
  const tech = b.technician_id ? db.prepare('SELECT name, phone FROM users WHERE id = ?').get(b.technician_id) : null;
  const estimate = db.prepare('SELECT id, items, labour, parts, total, notes, status, created_at FROM repair_estimates WHERE booking_id = ? ORDER BY id DESC LIMIT 1').get(b.id);
  return {
    ref: b.ref, name: b.name, appliance_type: b.appliance_type, appliance_label: APPLIANCE_LABEL[b.appliance_type], brand: b.brand, model: b.model,
    problem: b.problem, pincode: b.pincode, address: b.address, preferred_date: b.preferred_date, preferred_time: b.preferred_time,
    status: b.status, status_label: label(b.status), payment_status: b.payment_status, final_amount: b.final_amount, created_at: b.created_at,
    technician: tech ? { name: tech.name, phone: tech.phone } : null,
    estimate: estimate ? { ...estimate, items: json(estimate.items, []) } : null,
    statuses,
    history: db.prepare('SELECT status, note, created_at FROM booking_status_history WHERE booking_id = ? ORDER BY id').all(b.id).map(h => ({ ...h, label: label(h.status) })),
  };
}

// ---- contact / support -------------------------------------------------------
r.post('/contact', bookingLimiter, ah(async (req, res) => {
  const b = parse(z.object({
    name: z.string().trim().min(2).max(80), phone: z.string().trim().regex(/^\d{10}$/).optional().or(z.literal('')),
    email: z.string().trim().email().optional().or(z.literal('')), subject: z.string().trim().min(3).max(120), message: z.string().trim().min(10).max(2000),
  }).refine(v => v.phone || v.email, { message: 'Give a phone number or email so we can reply', path: ['phone'] }), req.body);
  const ref = makeRef('CLS-S', 'support_requests');
  db.prepare('INSERT INTO support_requests(ref, user_id, name, phone, email, subject, message) VALUES (?,?,?,?,?,?,?)').run(ref, req.user?.id ?? null, b.name, b.phone || null, b.email || null, b.subject, b.message);
  await notifyStaff('support', `New enquiry ${ref}`, `${b.subject} — ${b.name}`, '/admin/support');
  res.status(201).json({ ref, message: 'Thanks — we have received your message.' });
}));

export default r;
