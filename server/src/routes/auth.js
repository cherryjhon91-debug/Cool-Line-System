import { Router } from 'express';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { db } from '../db.js';
import { ah, parse, HttpError, audit } from '../util.js';
import { issueSession, clearSession, publicUser, requireAuth } from '../auth.js';

const r = Router();
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: 'draft-7', legacyHeaders: false, message: { error: 'Too many attempts. Please wait 15 minutes and try again.' } });

const DUMMY_HASH = bcrypt.hashSync('timing-equaliser', 12);
const password = z.string().min(8, 'Use at least 8 characters').max(72)
  .regex(/[A-Za-z]/, 'Include a letter').regex(/\d/, 'Include a number');

r.post('/register', authLimiter, ah(async (req, res) => {
  const b = parse(z.object({
    name: z.string().trim().min(2).max(80),
    email: z.string().trim().toLowerCase().email().max(120),
    phone: z.string().trim().regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit Indian mobile number'),
    password,
  }), req.body);
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(b.email)) throw new HttpError(409, 'An account with this email already exists', { email: ['Already registered — try signing in'] });
  if (db.prepare('SELECT 1 FROM users WHERE phone = ?').get(b.phone)) throw new HttpError(409, 'An account with this mobile number already exists', { phone: ['Already registered — try signing in'] });
  const hash = await bcrypt.hash(b.password, 12);
  const user = db.transaction(() => {
    const id = db.prepare("INSERT INTO users(role, name, email, phone, password_hash) VALUES ('customer',?,?,?,?)").run(b.name, b.email, b.phone, hash).lastInsertRowid;
    db.prepare('INSERT INTO customer_profiles(user_id) VALUES (?)').run(id);
    // Link earlier guest bookings made with the same phone number.
    db.prepare('UPDATE repair_bookings SET user_id = ? WHERE user_id IS NULL AND phone = ?').run(id, b.phone);
    return db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  })();
  issueSession(res, user);
  res.status(201).json({ user: publicUser(user) });
}));

r.post('/login', authLimiter, ah(async (req, res) => {
  const b = parse(z.object({ identifier: z.string().trim().min(3).max(120), password: z.string().min(1).max(200) }), req.body);
  const id = b.identifier.toLowerCase();
  const user = db.prepare('SELECT * FROM users WHERE email = ? OR phone = ?').get(id, id);
  // Always run bcrypt so response time does not reveal whether the account exists.
  const ok = await bcrypt.compare(b.password, user?.password_hash || DUMMY_HASH);
  if (!user || !ok) throw new HttpError(401, 'Email/mobile or password is incorrect');
  if (!user.is_active) throw new HttpError(403, 'This account has been disabled. Please contact support.');
  db.prepare('UPDATE users SET last_login_at = CURRENT_TIMESTAMP WHERE id = ?').run(user.id);
  issueSession(res, user);
  if (user.role !== 'customer') { req.user = user; audit(req, 'login', 'user', user.id); }
  res.json({ user: publicUser(user) });
}));

r.post('/logout', (req, res) => { clearSession(res); res.json({ ok: true }); });

r.get('/me', (req, res) => res.json({ user: req.user ? publicUser(req.user) : null }));

r.post('/change-password', requireAuth, authLimiter, ah(async (req, res) => {
  const b = parse(z.object({ current: z.string().min(1), next: password }), req.body);
  const u = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user.id);
  if (!await bcrypt.compare(b.current, u.password_hash)) throw new HttpError(400, 'Current password is incorrect', { current: ['Incorrect password'] });
  db.prepare('UPDATE users SET password_hash = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(await bcrypt.hash(b.next, 12), req.user.id);
  res.json({ ok: true });
}));

export default r;
