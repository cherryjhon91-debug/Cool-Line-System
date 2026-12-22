// Builds a static, display-only preview of the site for GitHub Pages.
// It starts the real API on a throwaway demo database, saves its public responses as JSON,
// then builds the website with a small in-browser stand-in for the API.
// Nothing is stored: forms, sign-in and checkout answer with a "preview only" message.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const client = path.join(root, 'client');
const out = path.join(root, 'preview-dist');
const base = `/${(process.env.PREVIEW_BASE || 'Cool-Line-System').replace(/^\/|\/$/g, '')}`;
const port = 4871;

// ---- 1. snapshot the public API ------------------------------------------------
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'coolline-'));
const server = spawn('node', ['src/index.js'], {
  cwd: path.join(root, 'server'), stdio: ['ignore', 'ignore', 'inherit'],
  env: { ...process.env, NODE_ENV: 'development', PORT: String(port), SEED_DEMO: 'true',
    JWT_SECRET: randomBytes(48).toString('hex'), ADMIN_EMAIL: 'preview@example.com', ADMIN_PASSWORD: randomBytes(18).toString('base64url') + 'aA1!',
    DATABASE_PATH: path.join(tmp, 'preview.db'), UPLOAD_DIR: path.join(tmp, 'uploads') },
});
const data = {};
try {
  const get = async p => {
    const r = await fetch(`http://localhost:${port}/api${p}`);
    if (!r.ok) throw new Error(`${p} -> ${r.status}`);
    return r.json();
  };
  for (let i = 0; ; i++) {
    try { await get('/health'); break; } catch (e) { if (i > 60) throw e; await new Promise(r => setTimeout(r, 500)); }
  }
  for (const p of ['/site', '/service-areas', '/repair-charges', '/booking-statuses', '/testimonials', '/products/facets']) data[p] = await get(p);
  for (const c of data['/site'].categories) data[`/products/facets?category=${c.slug}`] = await get(`/products/facets?category=${c.slug}`);
  data.products = (await get('/products?availability=all&limit=60')).items;
  for (const p of data.products) data[`/products/${p.slug}`] = await get(`/products/${p.slug}`);
} finally { server.kill(); }

// ---- 2. in-browser stand-in for the API ------------------------------------------
function previewApi(DATA) {
  const realFetch = window.fetch.bind(window);
  const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  const list = v => (v || '').split(',').filter(Boolean);
  const products = q => {
    const num = k => (q.get(k) ? Number(q.get(k)) : null);
    const avail = q.get('availability') || 'available', term = (q.get('search') || '').toLowerCase();
    const within = (v, lo, hi) => (lo == null || (v != null && v >= lo)) && (hi == null || (v != null && v <= hi));
    const items = DATA.products.filter(p =>
      (!q.get('category') || p.category.slug === q.get('category'))
      && ['brand', 'condition', 'subtype', 'location'].every(k => !list(q.get(k)).length || list(q.get(k)).includes(p[k]))
      && within(p.price, num('min_price'), num('max_price')) && within(p.capacity_value, num('min_capacity'), num('max_capacity'))
      && (avail === 'available' ? p.status === 'available' && p.stock > 0 : avail === 'sold' ? p.status === 'sold' : true)
      && (!q.get('featured') || p.is_featured)
      && (!term || [p.name, p.brand, p.model, p.subtype].some(v => String(v || '').toLowerCase().includes(term))));
    if (q.get('sort') === 'price_asc') items.sort((a, b) => a.price - b.price);
    if (q.get('sort') === 'price_desc') items.sort((a, b) => b.price - a.price);
    if (q.get('sort') === 'newest') items.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
    const limit = Number(q.get('limit')) || 24, page = Number(q.get('page')) || 1;
    return { items: items.slice((page - 1) * limit, page * limit), total: items.length, page, pages: Math.ceil(items.length / limit) };
  };
  window.fetch = async (input, init) => {
    const url = new URL(typeof input === 'string' ? input : input.url || String(input), location.origin);
    if (url.origin !== location.origin || !url.pathname.startsWith('/api/')) return realFetch(input, init);
    const p = url.pathname.slice(4), q = url.searchParams;
    if (((init && init.method) || 'GET') !== 'GET') return reply({ error: 'This is a design preview, so nothing is sent or saved. This works on the full site.' }, 503);
    if (p === '/auth/me') return reply({ user: null });
    if (p === '/products') return reply(products(q));
    if (p === '/repair-charges') return reply(DATA[p].filter(c => !q.get('type') || c.appliance_type === q.get('type')));
    if (p === '/products/facets') return reply(DATA[q.get('category') ? `${p}?category=${q.get('category')}` : p] || DATA[p]);
    if (p.startsWith('/service-areas/check/')) {
      const area = DATA['/service-areas'].find(a => a.pincode === decodeURIComponent(p.split('/').pop()).trim());
      return reply({ serviceable: !!area, area: area || null });
    }
    if (p === '/bookings/track') return reply({ error: 'Booking tracking works on the full site. This is a design preview.' }, 404);
    return DATA[p] ? reply(DATA[p]) : reply({ error: 'Not available in this preview' }, 404);
  };
}

// ---- 3. build the website ------------------------------------------------------
const load = name => import(pathToFileURL(createRequire(path.join(client, 'package.json')).resolve(name)).href);
const { build } = await import(pathToFileURL(path.join(client, 'node_modules/vite/dist/node/index.js')).href);
const react = (await load('@vitejs/plugin-react')).default;
await build({
  root: client, configFile: false, base: `${base}/`, logLevel: 'warn',
  build: { outDir: out, emptyOutDir: true, assetsDir: 'build', chunkSizeWarningLimit: 1200 },
  plugins: [{
    name: 'preview-router-base', enforce: 'pre',
    transform(code, id) {
      if (!id.endsWith('/src/main.jsx')) return;
      const next = code.replace('<BrowserRouter ', `<BrowserRouter basename="${base}" `);
      if (next === code) throw new Error('BrowserRouter not found in main.jsx');
      return next;
    },
  }, react.default || react],
});

// ---- 4. point root-relative images at the project sub-path --------------------------
const fix = s => s.replace(/(["'`(])\/assets\//g, `$1${base}/assets/`);
for (const f of fs.readdirSync(out, { recursive: true })) {
  if (/\.(js|css|json)$/.test(f)) { const p = path.join(out, f); fs.writeFileSync(p, fix(fs.readFileSync(p, 'utf8'))); }
}
fs.writeFileSync(path.join(out, 'preview-api.js'), `(${previewApi})(${fix(JSON.stringify(data))});\n`);
const indexFile = path.join(out, 'index.html');
const html = fix(fs.readFileSync(indexFile, 'utf8')).replace('<head>', `<head>\n    <meta name="robots" content="noindex" />\n    <script src="${base}/preview-api.js"></script>`);
// A copy per page lets direct links and refreshes work; 404.html covers everything else.
const pages = ['repair/washing-machine', 'repair/refrigerator', 'repair/air-conditioner', 'pre-owned', 'book-repair', 'track-booking', 'about', 'contact', 'login', 'staff-login', 'register', 'cart', 'privacy-policy', 'terms', 'image-credits',
  ...data['/site'].categories.map(c => `pre-owned/${c.slug}`), ...data.products.map(p => `product/${p.slug}`)];
for (const p of pages) { fs.mkdirSync(path.join(out, p), { recursive: true }); fs.writeFileSync(path.join(out, p, 'index.html'), html); }
fs.writeFileSync(indexFile, html);
fs.writeFileSync(path.join(out, '404.html'), html);
fs.rmSync(path.join(out, 'robots.txt'), { force: true });
console.log(`Preview built: ${pages.length + 1} pages, ${data.products.length} products, base ${base}/`);
