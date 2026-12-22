import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import path from 'node:path';
import fs from 'node:fs';
import { db, migrate, ROOT } from './db.js';
import { seedBase, seedDemo } from './seed.js';
import { loadUser, csrfGuard, jwtSecret } from './auth.js';
import { HttpError } from './util.js';
import publicRoutes from './routes/public.js';
import authRoutes from './routes/auth.js';
import accountRoutes from './routes/account.js';
import { checkoutRouter, razorpayWebhook } from './routes/checkout.js';
import technicianRoutes from './routes/technician.js';
import adminRoutes from './routes/admin.js';
import { UPLOAD_DIR } from './services/uploads.js';

jwtSecret(); // fail fast in production if the secret is missing
migrate();
seedBase();
if (process.env.SEED_DEMO !== 'false') seedDemo();

const app = express();
const isProd = process.env.NODE_ENV === 'production';
app.set('trust proxy', Number(process.env.TRUST_PROXY || 0));
app.disable('x-powered-by');
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'same-site' },
  // Vite dev server serves the UI in development. In production allow exactly what the site
  // loads: Google Fonts, Razorpay Checkout (script + payment frame + API), and Google Maps embeds.
  contentSecurityPolicy: isProd ? {
    useDefaults: true,
    directives: {
      'script-src': ["'self'", 'https://checkout.razorpay.com'],
      'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      'font-src': ["'self'", 'data:', 'https://fonts.gstatic.com'],
      'img-src': ["'self'", 'data:', 'blob:', 'https:'],
      'connect-src': ["'self'", 'https://api.razorpay.com', 'https://lumberjack.razorpay.com'],
      'frame-src': ["'self'", 'https://api.razorpay.com', 'https://checkout.razorpay.com', 'https://www.google.com', 'https://maps.google.com'],
      'worker-src': ["'self'", 'blob:'],
    },
  } : false,
}));
const origins = (process.env.CLIENT_ORIGIN || process.env.RENDER_EXTERNAL_URL || 'http://localhost:5173').split(',').map(s => s.trim());
app.use(cors({ origin: origins, credentials: true }));
app.use(morgan(isProd ? 'combined' : 'dev'));
app.use(cookieParser());

// Razorpay webhook needs the raw body for signature verification — mount before JSON parsing.
app.post('/api/payments/webhook', express.raw({ type: 'application/json', limit: '1mb' }), razorpayWebhook);

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false, limit: '1mb' }));
app.use('/api', rateLimit({ windowMs: 15 * 60 * 1000, limit: 600, standardHeaders: 'draft-7', legacyHeaders: false, message: { error: 'Too many requests. Please slow down.' } }));
app.use('/api', loadUser, csrfGuard);

app.get('/api/health', (_req, res) => res.json({ status: 'ok', service: 'Cool Line System API', db: db.prepare('SELECT 1 ok').get().ok === 1, time: new Date().toISOString() }));
app.use('/api/auth', authRoutes);
app.use('/api/account', accountRoutes);
app.use('/api/checkout', checkoutRouter);
app.use('/api/technician', technicianRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api', publicRoutes);

// Uploaded images (already re-encoded to WebP by sharp)
app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '30d', immutable: true, setHeaders: res => res.setHeader('X-Content-Type-Options', 'nosniff') }));

// XML sitemap built from live data
app.get('/sitemap.xml', (req, res) => {
  const base = (process.env.PUBLIC_SITE_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
  const staticPaths = ['/', '/repair/washing-machine', '/repair/refrigerator', '/repair/air-conditioner', '/pre-owned', '/book-repair', '/track-booking', '/about', '/contact', '/privacy-policy', '/terms'];
  const cats = db.prepare('SELECT slug FROM categories WHERE is_active = 1').all().map(c => `/pre-owned/${c.slug}`);
  const prods = db.prepare("SELECT slug, updated_at FROM products WHERE status IN ('available','reserved')").all();
  const url = (loc, lastmod) => `<url><loc>${base}${loc}</loc>${lastmod ? `<lastmod>${lastmod.slice(0, 10)}</lastmod>` : ''}</url>`;
  res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${[...staticPaths, ...cats].map(p => url(p)).join('')}${prods.map(p => url(`/product/${p.slug}`, p.updated_at)).join('')}</urlset>`);
});

// In production, serve the built client from the same origin (SPA fallback).
const dist = path.join(ROOT, '..', 'client', 'dist');
if (isProd && fs.existsSync(dist)) {
  app.use(express.static(dist, { maxAge: '1h', index: false }));
  app.get(/^\/(?!api|uploads).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

app.use('/api', (_req, _res, next) => next(new HttpError(404, 'Not found')));
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, _next) => {
  const status = err.status || (err.code === 'LIMIT_FILE_SIZE' ? 413 : err.type === 'entity.too.large' ? 413 : 500);
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 ? 'Something went wrong on our side. Please try again.' : (err.code === 'LIMIT_FILE_SIZE' ? 'Image is too large (max 8 MB)' : err.message), details: err.details });
});

const port = Number(process.env.PORT || 4000);
app.listen(port, () => console.log(`Cool Line System API running on http://localhost:${port}`));
