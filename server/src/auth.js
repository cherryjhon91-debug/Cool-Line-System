import jwt from 'jsonwebtoken';
import { db, json } from './db.js';
import { HttpError } from './util.js';

const COOKIE = 'cls_session';
const isProd = process.env.NODE_ENV === 'production';

export function jwtSecret() {
  const s = process.env.JWT_SECRET;
  if (!s || s.length < 32 || s.startsWith('replace-with')) {
    if (isProd) throw new Error('JWT_SECRET must be set to a long random value in production');
    return s || 'development-only-insecure-secret-change-me-please';
  }
  return s;
}

export function issueSession(res, user) {
  const token = jwt.sign({ sub: user.id, role: user.role }, jwtSecret(), { expiresIn: '7d' });
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: isProd, maxAge: 7 * 24 * 3600 * 1000, path: '/' });
}
export function clearSession(res) { res.clearCookie(COOKIE, { path: '/' }); }

export const publicUser = u => u && ({ id: u.id, name: u.name, email: u.email, phone: u.phone, role: u.role, permissions: permissionsFor(u.role) });

export function permissionsFor(role) {
  const r = db.prepare('SELECT permissions FROM roles WHERE name = ?').get(role);
  return json(r?.permissions, []);
}

/** Loads req.user from the session cookie when present (never fails). */
export function loadUser(req, _res, next) {
  const token = req.cookies?.[COOKIE];
  if (token) {
    try {
      const { sub } = jwt.verify(token, jwtSecret());
      const u = db.prepare('SELECT id, name, email, phone, role, is_active FROM users WHERE id = ?').get(sub);
      if (u && u.is_active) req.user = u;
    } catch { /* invalid/expired token: treat as signed out */ }
  }
  next();
}

/**
 * CSRF defence for cookie sessions: state-changing requests must carry the
 * X-Requested-With header, which browsers will not send cross-origin without a
 * CORS preflight that our CORS policy rejects. Webhooks are exempt (signed).
 */
export function csrfGuard(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.path.startsWith('/payments/webhook')) return next();
  if (req.get('X-Requested-With') !== 'CoolLine') return res.status(403).json({ error: 'Request blocked (missing CSRF header)' });
  next();
}

export function requireAuth(req, _res, next) {
  if (!req.user) return next(new HttpError(401, 'Please sign in to continue'));
  next();
}
export const requireRole = (...roles) => (req, _res, next) => {
  if (!req.user) return next(new HttpError(401, 'Please sign in to continue'));
  if (!roles.includes(req.user.role)) return next(new HttpError(403, 'You do not have access to this area'));
  next();
};
/** Staff-side permission check. Admin role holds '*'. */
export const requirePerm = perm => (req, _res, next) => {
  if (!req.user) return next(new HttpError(401, 'Please sign in to continue'));
  const perms = permissionsFor(req.user.role);
  if (!(perms.includes('*') || perms.includes(perm))) return next(new HttpError(403, `Missing permission: ${perm}`));
  next();
};
