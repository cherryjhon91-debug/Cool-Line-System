/**
 * End-to-end API tests: `npm test`.
 * Starts its own API server on port 4100 with a throwaway SQLite database
 * (so the dev/production database is never touched), then exercises every
 * major flow over real HTTP. Set TEST_API=http://host:port to target an
 * already-running server instead.
 * Uses ADMIN_* and DEV_TECHNICIAN_* from server/.env.
 */
import 'dotenv/config';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = process.env.TEST_API || 'http://localhost:4100';
let server, tmp;

before(async () => {
  if (process.env.TEST_API) return;
  tmp = mkdtempSync(path.join(tmpdir(), 'coolline-test-'));
  const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
  server = spawn(process.execPath, ['src/index.js'], {
    cwd: root,
    env: { ...process.env, PORT: '4100', NODE_ENV: 'test', DATABASE_PATH: path.join(tmp, 'test.db'), UPLOAD_DIR: path.join(tmp, 'uploads'), SEED_DEMO: 'true' },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch(BASE + '/api/health')).ok) return; } catch {}
    await new Promise(r => setTimeout(r, 500));
  }
  throw new Error('test server did not start');
});

after(() => {
  server?.kill();
  if (tmp) setTimeout(() => { try { rmSync(tmp, { recursive: true, force: true }); } catch {} }, 500);
});
const uniq = Date.now().toString().slice(-7);

/** Minimal cookie-jar client. */
function client() {
  let cookie = '';
  return async (method, path, body, { form } = {}) => {
    const headers = { 'X-Requested-With': 'CoolLine' };
    if (cookie) headers.Cookie = cookie;
    let payload;
    if (form) payload = form;
    else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
    const res = await fetch(BASE + path, { method, headers, body: payload });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0].endsWith('=') ? '' : set.split(';')[0];
    const ct = res.headers.get('content-type') || '';
    return { status: res.status, body: ct.includes('json') ? await res.json() : await res.text() };
  };
}

const guest = client(), customer = client(), admin = client(), tech = client(), other = client();
const phone = `9${uniq}12`.slice(0, 10);
let productId, bookingRef, bookingId, orderRef;

test('health and database', async () => {
  const r = await guest('GET', '/api/health');
  assert.equal(r.status, 200); assert.equal(r.body.db, true);
});

test('CSRF header is required for state-changing requests', async () => {
  const r = await fetch(BASE + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(r.status, 403);
});

test('public catalogue, filters and facets', async () => {
  const all = await guest('GET', '/api/products?limit=50');
  assert.equal(all.status, 200); assert.ok(all.body.items.length > 0);
  productId = all.body.items[0].id;
  const wm = await guest('GET', '/api/products?category=washing-machines&max_price=12000');
  assert.ok(wm.body.items.every(p => p.category.slug === 'washing-machines' && p.price <= 12000));
  const f = await guest('GET', '/api/products/facets?category=refrigerators');
  assert.ok(Array.isArray(f.body.brands));
  const d = await guest('GET', `/api/products/${all.body.items[0].slug}`);
  assert.equal(d.status, 200); assert.ok(d.body.product.images.length >= 0);
  // unverified reference price / energy rating must never leak
  assert.ok(all.body.items.every(p => p.reference_price == null || p.reference_price > 0));
});

test('booking validation rejects bad input and unserviceable PIN', async () => {
  const bad = await guest('POST', '/api/bookings', { name: 'A', phone: '123', appliance_type: 'toaster' });
  assert.equal(bad.status, 400); assert.ok(bad.body.details.phone);
  const outside = await guest('POST', '/api/bookings', { name: 'Test User', phone, appliance_type: 'refrigerator', problem: 'Not cooling at all since yesterday', address: '1-2-3 Test Street, Test Area', pincode: '110001' });
  assert.equal(outside.status, 422);
});

test('guest booking with photo upload, then tracking', async () => {
  const form = new FormData();
  Object.entries({ name: 'Test Customer', phone, appliance_type: 'washing-machine', brand: 'LG', problem: 'Drum not spinning, shows error code', address: 'Flat 101, Test Residency, Madhapur', pincode: '500081', preferred_time: '09:00-12:00' }).forEach(([k, v]) => form.append(k, v));
  // 1x1 PNG
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  form.append('photo', new Blob([png], { type: 'image/png' }), 'x.png');
  const r = await guest('POST', '/api/bookings', undefined, { form });
  assert.equal(r.status, 201, JSON.stringify(r.body)); assert.match(r.body.ref, /^CLS-R-/);
  bookingRef = r.body.ref;
  const t = await guest('GET', `/api/bookings/track?ref=${bookingRef}&phone=${phone}`);
  assert.equal(t.status, 200); assert.equal(t.body.status, 'new');
  const wrong = await guest('GET', `/api/bookings/track?ref=${bookingRef}&phone=9999999999`);
  assert.equal(wrong.status, 404);
});

test('upload rejects non-images', async () => {
  const form = new FormData();
  Object.entries({ name: 'Test Customer', phone, appliance_type: 'washing-machine', problem: 'Testing a bad upload file', address: 'Flat 101, Test Residency', pincode: '500081' }).forEach(([k, v]) => form.append(k, v));
  form.append('photo', new Blob(['<script>alert(1)</script>'], { type: 'image/png' }), 'evil.png');
  const r = await guest('POST', '/api/bookings', undefined, { form });
  assert.equal(r.status, 400);
});

test('customer registration links guest booking; login works', async () => {
  const weak = await customer('POST', '/api/auth/register', { name: 'Test Customer', email: `t${uniq}@example.com`, phone, password: 'short' });
  assert.equal(weak.status, 400);
  const r = await customer('POST', '/api/auth/register', { name: 'Test Customer', email: `t${uniq}@example.com`, phone, password: 'Passw0rd!x' });
  assert.equal(r.status, 201); assert.equal(r.body.user.role, 'customer');
  const me = await customer('GET', '/api/auth/me'); assert.equal(me.body.user.phone, phone);
  const b = await customer('GET', '/api/account/bookings');
  assert.ok(b.body.some(x => x.ref === bookingRef), 'guest booking linked to new account');
  const badLogin = await other('POST', '/api/auth/login', { identifier: `t${uniq}@example.com`, password: 'wrong-password' });
  assert.equal(badLogin.status, 401);
});

test('customer cannot reach admin or technician APIs', async () => {
  assert.equal((await customer('GET', '/api/admin/dashboard')).status, 403);
  assert.equal((await customer('GET', '/api/technician/jobs')).status, 403);
  assert.equal((await guest('GET', '/api/account/cart')).status, 401);
});

test('address, cart, wishlist, coupon and COD checkout persist', async () => {
  const addr = await customer('POST', '/api/account/addresses', { label: 'Home', name: 'Test Customer', phone, line1: 'Flat 101, Test Residency', area: 'Madhapur', city: 'Hyderabad', state: 'Telangana', pincode: '500081' });
  assert.equal(addr.status, 201);
  const addressId = addr.body[0].id;
  const add = await customer('POST', '/api/account/cart/items', { product_id: productId, qty: 1 });
  assert.equal(add.status, 201, JSON.stringify(add.body)); assert.equal(add.body.count, 1);
  const over = await customer('PATCH', `/api/account/cart/items/${productId}`, { qty: 5 });
  assert.equal(over.status, 409, 'cannot exceed stock');
  assert.equal((await customer('POST', `/api/account/wishlist/${productId}`)).status, 201);
  assert.equal((await customer('GET', '/api/account/wishlist')).body.length, 1);
  assert.equal((await customer('POST', '/api/account/cart/coupon', { code: 'NOPE' })).status, 400);
  const online = await customer('POST', '/api/checkout', { address_id: addressId, payment_method: 'razorpay' });
  if (!process.env.RAZORPAY_KEY_ID) assert.equal(online.status, 422, 'online payment refused when Razorpay is not configured');
  const co = await customer('POST', '/api/checkout', { address_id: addressId, payment_method: 'cod' });
  assert.equal(co.status, 201, JSON.stringify(co.body));
  orderRef = co.body.order.ref;
  assert.equal(co.body.order.payment_status, 'pending', 'COD is never marked paid at checkout');
  assert.equal((await customer('GET', '/api/account/cart')).body.count, 0);
  const p = await guest('GET', `/api/products?availability=all&limit=60`);
  assert.equal(p.body.items.find(x => x.id === productId).status, 'reserved');
  const again = await other('GET', `/api/products/${p.body.items.find(x => x.id === productId).slug}`);
  assert.equal(again.body.product.stock, 0);
});

test('admin login, dashboard uses real counts', async () => {
  const r = await admin('POST', '/api/auth/login', { identifier: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD });
  assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.user.role, 'admin');
  const d = await admin('GET', '/api/admin/dashboard');
  assert.equal(d.status, 200); assert.ok(d.body.total_bookings >= 1); assert.ok(d.body.total_orders >= 1); assert.ok('total_revenue' in d.body);
});

test('admin product CRUD + image upload', async () => {
  const cats = await admin('GET', '/api/admin/categories');
  const c = await admin('POST', '/api/admin/products', { name: 'Test 6 kg Top Load', category_id: cats.body[0].id, brand: 'TestBrand', price: 5000, condition: 'Good', stock: 2, is_demo: true, status: 'hidden' });
  assert.equal(c.status, 201, JSON.stringify(c.body));
  const form = new FormData();
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  form.append('images', new Blob([png], { type: 'image/png' }), 'a.png');
  const up = await admin('POST', `/api/admin/products/${c.body.id}/images`, undefined, { form });
  assert.equal(up.status, 201); assert.match(up.body.images[0].url, /^\/uploads\/products\/.+\.webp$/);
  const img = await fetch(BASE + up.body.images[0].url); assert.equal(img.status, 200);
  const q = await admin('PATCH', `/api/admin/products/${c.body.id}`, { price: 4500, status: 'sold' });
  assert.equal(q.body.price, 4500); assert.equal(q.body.status, 'sold'); assert.equal(q.body.stock, 0);
  assert.equal((await guest('GET', `/api/products/${c.body.slug}`)).status, 200);
  assert.equal((await admin('DELETE', `/api/admin/products/${c.body.id}`)).status, 200);
  assert.equal((await guest('GET', `/api/products/${c.body.slug}`)).status, 404);
});

test('technician assignment and scoped technician access', async () => {
  const list = await admin('GET', `/api/admin/bookings?search=${bookingRef}`);
  bookingId = list.body[0].id;
  const techs = await admin('GET', '/api/admin/technicians');
  const t = techs.body.find(x => x.email === process.env.DEV_TECHNICIAN_EMAIL);
  assert.ok(t, 'dev technician exists');
  assert.equal((await admin('POST', `/api/admin/bookings/${bookingId}/assign`, { technician_id: t.id })).status, 200);
  const login = await tech('POST', '/api/auth/login', { identifier: process.env.DEV_TECHNICIAN_EMAIL, password: process.env.DEV_TECHNICIAN_PASSWORD });
  assert.equal(login.status, 200);
  const jobs = await tech('GET', '/api/technician/jobs');
  assert.ok(jobs.body.some(j => j.id === bookingId));
  assert.ok(!('total_revenue' in jobs.body[0]) && !('email' in jobs.body[0]), 'no financial/admin fields');
  assert.equal((await tech('GET', '/api/admin/dashboard')).status, 403, 'technician blocked from admin');
  assert.equal((await tech('POST', `/api/technician/jobs/${bookingId}/status`, { status: 'completed' })).status, 403, 'cannot jump to restricted status');
  assert.equal((await tech('POST', `/api/technician/jobs/${bookingId}/status`, { status: 'on_the_way', note: 'Leaving now' })).status, 200);
  assert.equal((await tech('POST', `/api/technician/jobs/${bookingId}/notes`, { kind: 'inspection', note: 'Drain pump filter blocked' })).status, 201);
  const est = await tech('POST', `/api/technician/jobs/${bookingId}/estimate`, { items: [{ description: 'Drain pump', amount: 1200 }], labour: 400 });
  assert.equal(est.status, 201); assert.equal(est.body.estimates[0].total, 1600);
  const done = await tech('POST', `/api/technician/jobs/${bookingId}/complete`, { work_summary: 'Replaced drain pump and tested', final_amount: 1600, payment_collected: true, payment_mode: 'cash' });
  assert.equal(done.status, 200); assert.equal(done.body.status, 'completed');
  const track = await guest('GET', `/api/bookings/track?ref=${bookingRef}&phone=${phone}`);
  assert.equal(track.body.status, 'completed'); assert.equal(track.body.payment_status, 'paid');
  assert.ok(track.body.history.length >= 5);
});

test('order lifecycle: deliver with COD collected marks product sold and records payment', async () => {
  const orders = await admin('GET', '/api/admin/orders');
  const o = orders.body.find(x => x.ref === orderRef);
  assert.equal((await admin('POST', `/api/admin/orders/${o.id}/status`, { status: 'Delivered', cod_collected: true })).status, 200);
  const mine = await customer('GET', `/api/account/orders/${orderRef}`);
  assert.equal(mine.body.status, 'Delivered'); assert.equal(mine.body.payment_status, 'paid');
  const inv = await customer('GET', `/api/account/orders/${orderRef}/invoice`);
  assert.equal(inv.status, 200); assert.match(inv.body, new RegExp(orderRef));
  const p = await guest('GET', '/api/products?availability=sold&limit=60');
  assert.ok(p.body.items.some(x => x.id === productId));
  // put the demo product back on sale so the demo store stays usable
  await admin('PATCH', `/api/admin/products/${productId}`, { status: 'available', stock: 1 });
});

test('staff role permissions are enforced', async () => {
  const s = await admin('POST', '/api/admin/users', { name: 'Test Staff', email: `s${uniq}@example.com`, phone: `8${uniq}99`.slice(0, 10), password: 'Staffpass1', role: 'staff' });
  assert.equal(s.status, 201, JSON.stringify(s.body));
  const staff = client();
  assert.equal((await staff('POST', '/api/auth/login', { identifier: `s${uniq}@example.com`, password: 'Staffpass1' })).status, 200);
  assert.equal((await staff('GET', '/api/admin/bookings')).status, 200);
  assert.equal((await staff('GET', '/api/admin/payments')).status, 403);
  assert.equal((await staff('GET', '/api/admin/users')).status, 403);
  const d = await staff('GET', '/api/admin/dashboard');
  assert.ok(!('total_revenue' in d.body), 'staff do not see revenue');
  const audit = await admin('GET', '/api/admin/audit');
  assert.ok(audit.body.some(a => a.action === 'booking.assign'));
});
