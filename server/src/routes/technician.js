import { Router } from 'express';
import { z } from 'zod';
import { db, json } from '../db.js';
import { ah, parse, HttpError, audit } from '../util.js';
import { requireRole } from '../auth.js';
import { upload, saveImage } from '../services/uploads.js';
import { notifyStaff, notifyUser } from '../services/notify.js';
import { APPLIANCE_LABEL } from '../catalog.js';

const r = Router();
r.use(requireRole('technician'));

const statusLabel = code => db.prepare('SELECT label FROM booking_statuses WHERE code = ?').get(code)?.label || code;

/** Only the job's current technician may see or touch it. */
function myJob(req) {
  const b = db.prepare('SELECT * FROM repair_bookings WHERE id = ? AND technician_id = ?').get(req.params.id, req.user.id);
  if (!b) throw new HttpError(404, 'Job not found or not assigned to you');
  return b;
}

/** Customer data limited to what is needed to do the job. No financial/admin data. */
function jobView(b, full = false) {
  const v = {
    id: b.id, ref: b.ref, appliance_type: b.appliance_type, appliance_label: APPLIANCE_LABEL[b.appliance_type], brand: b.brand, model: b.model,
    problem: b.problem, customer_name: b.name, customer_phone: b.phone, address: b.address, pincode: b.pincode,
    preferred_date: b.preferred_date, preferred_time: b.preferred_time, photo_url: b.photo_url,
    status: b.status, status_label: statusLabel(b.status), final_amount: b.final_amount, payment_status: b.payment_status, created_at: b.created_at, completed_at: b.completed_at,
  };
  if (full) Object.assign(v, {
    notes: db.prepare("SELECT n.id, n.kind, n.note, n.created_at, u.name author FROM booking_notes n LEFT JOIN users u ON u.id = n.author_id WHERE n.booking_id = ? AND n.kind != 'internal' ORDER BY n.id").all(b.id),
    photos: db.prepare('SELECT id, url, caption, created_at FROM booking_photos WHERE booking_id = ? ORDER BY id').all(b.id),
    estimates: db.prepare('SELECT id, items, labour, parts, total, notes, status, created_at FROM repair_estimates WHERE booking_id = ? ORDER BY id DESC').all(b.id).map(e => ({ ...e, items: json(e.items, []) })),
    history: db.prepare('SELECT status, note, created_at FROM booking_status_history WHERE booking_id = ? ORDER BY id').all(b.id).map(h => ({ ...h, label: statusLabel(h.status) })),
  });
  return v;
}

r.get('/jobs', (req, res) => {
  const scope = req.query.scope === 'history' ? 'AND s.is_terminal = 1' : 'AND (s.is_terminal = 0 OR s.is_terminal IS NULL)';
  const rows = db.prepare(`SELECT b.* FROM repair_bookings b LEFT JOIN booking_statuses s ON s.code = b.status WHERE b.technician_id = ? ${scope} ORDER BY COALESCE(b.preferred_date, b.created_at)`).all(req.user.id);
  res.json(rows.map(b => jobView(b)));
});
r.get('/statuses', (_req, res) => res.json(db.prepare('SELECT code, label FROM booking_statuses WHERE is_active = 1 AND technician_can_set = 1 ORDER BY sort').all()));
r.get('/jobs/:id', ah(async (req, res) => res.json(jobView(myJob(req), true))));

r.post('/jobs/:id/status', ah(async (req, res) => {
  const b = myJob(req);
  const { status, note } = parse(z.object({ status: z.string().min(2).max(40), note: z.string().max(500).optional() }), req.body);
  const s = db.prepare('SELECT * FROM booking_statuses WHERE code = ? AND is_active = 1 AND technician_can_set = 1').get(status);
  if (!s) throw new HttpError(403, 'Technicians cannot set that status');
  db.transaction(() => {
    db.prepare('UPDATE repair_bookings SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(status, b.id);
    db.prepare('INSERT INTO booking_status_history(booking_id, status, note, actor_id, actor_role) VALUES (?,?,?,?,?)').run(b.id, status, note || null, req.user.id, 'technician');
  })();
  audit(req, 'booking.status', 'repair_booking', b.id, { status });
  await notifyUser(b.user_id, 'booking', `${b.ref}: ${s.label}`, note || '', '/account/bookings', b.email);
  await notifyStaff('booking', `${b.ref} → ${s.label}`, `Updated by ${req.user.name}`, `/admin/bookings/${b.id}`);
  res.json(jobView(myJob(req), true));
}));

r.post('/jobs/:id/notes', ah(async (req, res) => {
  const b = myJob(req);
  const { kind, note } = parse(z.object({ kind: z.enum(['inspection', 'work']), note: z.string().trim().min(3).max(2000) }), req.body);
  db.prepare('INSERT INTO booking_notes(booking_id, author_id, kind, note) VALUES (?,?,?,?)').run(b.id, req.user.id, kind, note);
  res.status(201).json(jobView(b, true));
}));

r.post('/jobs/:id/photos', upload.array('photos', 6), ah(async (req, res) => {
  const b = myJob(req);
  if (!req.files?.length) throw new HttpError(400, 'Attach at least one photo');
  for (const f of req.files) {
    const img = await saveImage(f, 'repairs', req.user.id);
    db.prepare('INSERT INTO booking_photos(booking_id, url, caption, uploaded_by) VALUES (?,?,?,?)').run(b.id, img.url, (req.body.caption || '').slice(0, 200) || null, req.user.id);
  }
  res.status(201).json(jobView(b, true));
}));

r.post('/jobs/:id/estimate', ah(async (req, res) => {
  const b = myJob(req);
  const e = parse(z.object({
    items: z.array(z.object({ description: z.string().trim().min(2).max(120), amount: z.coerce.number().int().min(0).max(500000) })).max(20).default([]),
    labour: z.coerce.number().int().min(0).max(500000), notes: z.string().max(1000).optional(),
  }), req.body);
  const parts = e.items.reduce((s, i) => s + i.amount, 0), total = parts + e.labour;
  db.transaction(() => {
    db.prepare('INSERT INTO repair_estimates(booking_id, technician_id, items, labour, parts, total, notes) VALUES (?,?,?,?,?,?,?)').run(b.id, req.user.id, JSON.stringify(e.items), e.labour, parts, total, e.notes || null);
    if (db.prepare("SELECT 1 FROM booking_statuses WHERE code = 'estimate_shared' AND is_active = 1").get()) {
      db.prepare("UPDATE repair_bookings SET status = 'estimate_shared', updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(b.id);
      db.prepare('INSERT INTO booking_status_history(booking_id, status, note, actor_id, actor_role) VALUES (?,?,?,?,?)').run(b.id, 'estimate_shared', `Estimate ₹${total.toLocaleString('en-IN')}`, req.user.id, 'technician');
    }
  })();
  await notifyUser(b.user_id, 'booking', `Estimate for ${b.ref}`, `Estimated total ₹${total.toLocaleString('en-IN')}`, '/account/bookings', b.email);
  await notifyStaff('booking', `Estimate shared for ${b.ref}`, `₹${total.toLocaleString('en-IN')}`, `/admin/bookings/${b.id}`);
  res.status(201).json(jobView(myJob(req), true));
}));

/** Record completed work and (optionally) the amount collected from the customer. */
r.post('/jobs/:id/complete', ah(async (req, res) => {
  const b = myJob(req);
  const c = parse(z.object({
    work_summary: z.string().trim().min(5).max(2000), final_amount: z.coerce.number().int().min(0).max(1000000),
    payment_collected: z.boolean(), payment_mode: z.enum(['cash', 'upi-manual', 'not-collected']).default('not-collected'),
  }), req.body);
  if (c.payment_collected && c.payment_mode === 'not-collected') throw new HttpError(400, 'Choose how the payment was collected');
  db.transaction(() => {
    db.prepare("UPDATE repair_bookings SET status = 'completed', final_amount = ?, completion_notes = ?, completed_at = CURRENT_TIMESTAMP, payment_status = ?, payment_mode = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?")
      .run(c.final_amount, c.work_summary, c.payment_collected ? 'paid' : 'unpaid', c.payment_collected ? c.payment_mode : null, b.id);
    db.prepare('INSERT INTO booking_notes(booking_id, author_id, kind, note) VALUES (?,?,?,?)').run(b.id, req.user.id, 'work', c.work_summary);
    db.prepare('INSERT INTO booking_status_history(booking_id, status, note, actor_id, actor_role) VALUES (?,?,?,?,?)').run(b.id, 'completed', 'Work completed', req.user.id, 'technician');
    if (c.payment_collected && c.final_amount > 0) db.prepare("INSERT INTO payments(booking_id, provider, amount, status) VALUES (?,?,?, 'paid')").run(b.id, c.payment_mode, c.final_amount);
  })();
  audit(req, 'booking.complete', 'repair_booking', b.id, { final_amount: c.final_amount, collected: c.payment_collected });
  await notifyUser(b.user_id, 'booking', `${b.ref} completed`, 'Thank you for choosing Cool Line System.', '/account/bookings', b.email);
  await notifyStaff('booking', `${b.ref} completed`, `By ${req.user.name} — ₹${c.final_amount.toLocaleString('en-IN')}`, `/admin/bookings/${b.id}`);
  res.json(jobView(myJob(req), true));
}));

export default r;
