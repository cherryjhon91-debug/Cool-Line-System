import bcrypt from 'bcryptjs';
import fs from 'node:fs';
import path from 'node:path';
import { db, ROOT, getSetting, setSetting } from './db.js';
import { uniqueSlug } from './util.js';

const STAFF_PERMS = ['dashboard', 'products', 'categories', 'orders', 'bookings', 'technicians', 'customers', 'service_areas', 'reviews', 'coupons', 'content', 'media', 'notifications', 'support'];

/** Idempotent base data: safe to run on every start. Never overwrites admin edits. */
export function seedBase() {
  const ins = db.prepare('INSERT OR IGNORE INTO roles(name, label, permissions) VALUES (?,?,?)');
  ins.run('admin', 'Administrator', JSON.stringify(['*']));
  ins.run('staff', 'Staff', JSON.stringify(STAFF_PERMS));
  ins.run('technician', 'Technician', JSON.stringify([]));
  ins.run('customer', 'Customer', JSON.stringify([]));

  if (!db.prepare('SELECT 1 FROM booking_statuses').get()) {
    const s = db.prepare('INSERT INTO booking_statuses(code, label, sort, is_terminal, technician_can_set) VALUES (?,?,?,?,?)');
    [['new', 'New Request', 10, 0, 0], ['under_review', 'Under Review', 20, 0, 0], ['technician_assigned', 'Technician Assigned', 30, 0, 0],
     ['appointment_confirmed', 'Appointment Confirmed', 40, 0, 1], ['on_the_way', 'Technician on the Way', 50, 0, 1],
     ['inspection_completed', 'Inspection Completed', 60, 0, 1], ['estimate_shared', 'Estimate Shared', 70, 0, 1],
     ['repair_in_progress', 'Repair in Progress', 80, 0, 1], ['completed', 'Completed', 90, 1, 0], ['cancelled', 'Cancelled', 100, 1, 0]]
      .forEach(x => s.run(...x));
  }

  if (!db.prepare('SELECT 1 FROM categories').get()) {
    const c = db.prepare('INSERT INTO categories(slug, name, appliance_type, description, sort) VALUES (?,?,?,?,?)');
    c.run('washing-machines', 'Pre-Owned Washing Machines', 'washing-machine', 'Front-load, top-load and semi-automatic washing machines, inspected before sale.', 1);
    c.run('refrigerators', 'Pre-Owned Refrigerators', 'refrigerator', 'Single-door, double-door, side-by-side and French-door refrigerators.', 2);
    c.run('air-conditioners', 'Pre-Owned Air Conditioners', 'air-conditioner', 'Split, window and inverter air conditioners.', 3);
  }

  if (!db.prepare('SELECT 1 FROM service_areas').get()) {
    // Starter list for Hyderabad. Review and edit in Admin → Service Areas before launch.
    const a = db.prepare('INSERT INTO service_areas(pincode, area) VALUES (?,?)');
    [['500001', 'Abids'], ['500003', 'Secunderabad'], ['500004', 'Khairatabad'], ['500016', 'Begumpet'], ['500032', 'Gachibowli'],
     ['500033', 'Jubilee Hills'], ['500034', 'Banjara Hills'], ['500038', 'Ameerpet'], ['500049', 'Miyapur'], ['500060', 'Dilsukhnagar'],
     ['500072', 'Kukatpally'], ['500074', 'LB Nagar'], ['500081', 'Madhapur'], ['500084', 'Kondapur']].forEach(x => a.run(...x));
  }

  if (!db.prepare('SELECT 1 FROM repair_charges').get()) {
    // Prices left blank (= "quoted after inspection") until the business configures them.
    const rc = db.prepare('INSERT INTO repair_charges(appliance_type, service, price_from, notes, sort) VALUES (?,?,?,?,?)');
    [['washing-machine', 'Inspection & diagnosis visit'], ['washing-machine', 'Drum / bearing repair'], ['washing-machine', 'Drain pump / water inlet repair'], ['washing-machine', 'PCB / control panel repair'],
     ['refrigerator', 'Inspection & diagnosis visit'], ['refrigerator', 'Gas charging'], ['refrigerator', 'Compressor replacement'], ['refrigerator', 'Thermostat / defrost repair'],
     ['air-conditioner', 'Inspection & diagnosis visit'], ['air-conditioner', 'General service (wet wash)'], ['air-conditioner', 'Gas top-up / refill'], ['air-conditioner', 'Installation / uninstallation']]
      .forEach(([t, s], i) => rc.run(t, s, null, 'Quoted after inspection', i));
  }

  const defaults = {
    company: { name: 'Cool Line System', tagline: 'Repair · Restore · Resell', phone: '+91 90000 00000', email: 'hello@example.com', address: 'Hyderabad, Telangana, India', hours: 'Mon–Sat, 9:00 AM – 8:00 PM', gstin: '', map_url: '', is_placeholder: true },
    hero: { headline: 'Expert Appliance Care. Smarter Living.', subtext: 'Professional washing machine, refrigerator and air conditioner repair services, along with quality-checked pre-owned appliances in Hyderabad.', image: '/assets/hero/hero-showroom-warm-generated.webp' },
    social: { instagram: '', facebook: '', youtube: '', x: '' },
    delivery: { fee: 0, free_above: null, info: 'Delivery within our Hyderabad service areas is arranged after order confirmation. Our team will call to schedule a slot.' },
    whatsapp: { number: '', message: 'Hi Cool Line System, I have a question about' },
    business_verified: false,
    allow_demo_orders: true,
    payment_note: '',
    home_sections: { testimonials: true, featured: true, service_area: true },
  };
  for (const [k, v] of Object.entries(defaults)) if (getSetting(k) === null) setSetting(k, v);

  const seo = db.prepare('INSERT OR IGNORE INTO seo_pages(path, title, description) VALUES (?,?,?)');
  [['/', 'Cool Line System | Appliance Repair & Pre-Owned Appliances in Hyderabad', 'Washing machine, refrigerator and AC repair at home in Hyderabad, plus quality-checked pre-owned appliances.'],
   ['/repair/washing-machine', 'Washing Machine Repair in Hyderabad | Cool Line System', 'Front-load, top-load and semi-automatic washing machine repair and servicing at your doorstep in Hyderabad.'],
   ['/repair/refrigerator', 'Refrigerator Repair in Hyderabad | Cool Line System', 'Fridge not cooling? Single-door, double-door and side-by-side refrigerator repair in Hyderabad.'],
   ['/repair/air-conditioner', 'AC Repair & Service in Hyderabad | Cool Line System', 'Split and window AC servicing, gas refill, installation and repair across Hyderabad.'],
   ['/pre-owned', 'Pre-Owned Appliances in Hyderabad | Cool Line System', 'Inspected second-hand washing machines, refrigerators and air conditioners for sale in Hyderabad.'],
   ['/pre-owned/washing-machines', 'Pre-Owned Washing Machines in Hyderabad | Cool Line System', 'Buy inspected second-hand washing machines in Hyderabad.'],
   ['/pre-owned/refrigerators', 'Second-Hand Refrigerators in Hyderabad | Cool Line System', 'Buy inspected second-hand refrigerators in Hyderabad.'],
   ['/pre-owned/air-conditioners', 'Used AC for Sale in Hyderabad | Cool Line System', 'Buy inspected used split and window air conditioners in Hyderabad.'],
   ['/book-repair', 'Book an Appliance Repair in Hyderabad | Cool Line System', 'Book a technician for washing machine, refrigerator or AC repair in Hyderabad.']].forEach(x => seo.run(...x));

  ensureAdmin();
  ensureDevTechnician();
}

function ensureAdmin() {
  const { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
  if (!ADMIN_EMAIL || !ADMIN_PASSWORD) return;
  if (db.prepare("SELECT 1 FROM users WHERE role = 'admin'").get()) return;
  if (process.env.NODE_ENV === 'production' && ADMIN_PASSWORD === 'ChangeThisPassword123!') throw new Error('Change ADMIN_PASSWORD before running in production');
  db.prepare("INSERT INTO users(role, name, email, phone, password_hash) VALUES ('admin', 'Administrator', ?, NULL, ?)").run(ADMIN_EMAIL.toLowerCase(), bcrypt.hashSync(ADMIN_PASSWORD, 12));
  console.log(`[seed] admin account created for ${ADMIN_EMAIL}`);
}

/** Development helper: a technician login for testing the portal. Only when DEV_TECHNICIAN_* is set. */
function ensureDevTechnician() {
  const { DEV_TECHNICIAN_EMAIL: email, DEV_TECHNICIAN_PASSWORD: pw } = process.env;
  if (!email || !pw || process.env.NODE_ENV === 'production') return;
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) return;
  const id = db.prepare("INSERT INTO users(role, name, email, phone, password_hash) VALUES ('technician', 'Demo Technician', ?, '9000000001', ?)").run(email.toLowerCase(), bcrypt.hashSync(pw, 12)).lastInsertRowid;
  db.prepare("INSERT INTO technicians(user_id, skills, experience_years) VALUES (?, ?, 5)").run(id, JSON.stringify(['washing-machine', 'refrigerator', 'air-conditioner']));
  console.log(`[seed] development technician created for ${email}`);
}

// ---- demo content ---------------------------------------------------------------
function loadAssets() {
  const dir = path.join(ROOT, '..', 'client', 'public', 'assets');
  const read = f => { try { return JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch { return []; } };
  return [...read('credits.json'), ...read('generated.json')].filter(a => a.file && fs.existsSync(path.join(dir, '..', a.file)));
}
/** Pick photos whose subject matches all keywords of any pattern, in the given folder. */
function pickImages(assets, folder, patterns, n = 3, brand = "") {
  // Listings show the whole appliance: never internals/close-ups or in-use shots.
  const NOT_PRODUCT_SHOT = /internal|interior|compressor|pulsator|drum|valves|compartment|in use|tubs open|outdoor unit on wall/i;
  const inFolder = assets.filter(a => a.file.startsWith(`/assets/${folder}/`) && !NOT_PRODUCT_SHOT.test(a.subject));
  const scored = inFolder.map(a => {
    const s = (a.subject + ' ' + a.file).toLowerCase();
    const score = patterns.reduce((best, pat, i) => pat.every(k => s.includes(k)) ? Math.max(best, patterns.length - i) : best, 0);
    return { a, score };
  }).filter(x => x.score > 0);
  // Only the best-matching tier: never pad a twin-tub listing with front-loader photos.
  const top = Math.max(0, ...scored.map(x => x.score));
  const b = brand.toLowerCase(), hasBrand = x => (b && (x.a.file + " " + (x.a.title || "")).toLowerCase().includes(b) ? 1 : 0);
  return scored.filter(x => x.score === top).sort((x, y) => hasBrand(y) - hasBrand(x)).slice(0, n).map(x => x.a);
}

const DEMO_PRODUCTS = [
  ['washing-machines', 'washing-machines', [['front'], ['washing']], { name: '7 kg Front Load Washing Machine', brand: 'LG', model: 'FHM1207', subtype: 'Front Load', capacity_label: '7 kg', capacity_value: 7, price: 11990, condition: 'Excellent', age_months: 30, warranty_months: 3, featured: 1, specs: { 'Wash programs': '10', 'Spin speed': '1200 RPM', 'Motor': 'Inverter direct drive' } }],
  ['washing-machines', 'washing-machines', [['top'], ['washing']], { name: '6.5 kg Fully Automatic Top Load Washing Machine', brand: 'Samsung', model: 'WA65A4002VS', subtype: 'Top Load', capacity_label: '6.5 kg', capacity_value: 6.5, price: 8490, condition: 'Very Good', age_months: 36, warranty_months: 3, featured: 1, specs: { 'Wash programs': '6', 'Spin speed': '680 RPM' } }],
  ['washing-machines', 'washing-machines', [['twin'], ['semi'], ['washing']], { name: '7.5 kg Semi-Automatic Twin Tub Washing Machine', brand: 'Whirlpool', model: 'SuperWash 7.5', subtype: 'Semi-Automatic', capacity_label: '7.5 kg', capacity_value: 7.5, price: 5490, condition: 'Good', age_months: 48, warranty_months: null, specs: { 'Wash timer': '15 min', 'Spin timer': '5 min' } }],
  ['washing-machines', 'washing-machines', [['front'], ['washing']], { name: '8 kg Front Load Washing Machine with Steam', brand: 'Bosch', model: 'WAJ2846SIN', subtype: 'Front Load', capacity_label: '8 kg', capacity_value: 8, price: 16490, condition: 'Like New', age_months: 14, warranty_months: 6, specs: { 'Spin speed': '1400 RPM', 'Steam': 'Yes' } }],
  ['refrigerators', 'refrigerators', [['double'], ['top-freezer'], ['refrigerator']], { name: '253 L Frost-Free Double Door Refrigerator', brand: 'Samsung', model: 'RT28T3122S8', subtype: 'Double Door', capacity_label: '253 L', capacity_value: 253, price: 13990, condition: 'Very Good', age_months: 34, warranty_months: 3, featured: 1, specs: { 'Defrost': 'Frost free', 'Compressor': 'Digital inverter' } }],
  ['refrigerators', 'refrigerators', [['single'], ['refrigerator']], { name: '190 L Direct Cool Single Door Refrigerator', brand: 'Godrej', model: 'RD EDGEPRO 190', subtype: 'Single Door', capacity_label: '190 L', capacity_value: 190, price: 7490, condition: 'Excellent', age_months: 26, warranty_months: 3, specs: { 'Defrost': 'Direct cool (manual)' } }],
  ['refrigerators', 'refrigerators', [['side-by-side'], ['side by side'], ['refrigerator']], { name: '650 L Side-by-Side Refrigerator', brand: 'LG', model: 'GC-B257KQBV', subtype: 'Side-by-Side', capacity_label: '650 L', capacity_value: 650, price: 42990, condition: 'Excellent', age_months: 22, warranty_months: 6, featured: 1, specs: { 'Compressor': 'Inverter linear', 'Dispenser': 'No' } }],
  ['refrigerators', 'refrigerators', [['french'], ['refrigerator']], { name: '580 L French Door Refrigerator', brand: 'Haier', model: 'HRB-738', subtype: 'French Door', capacity_label: '580 L', capacity_value: 580, price: 48990, condition: 'Like New', age_months: 12, warranty_months: 6, specs: { 'Drawers': '2 freezer drawers' } }],
  ['air-conditioners', 'air-conditioners', [['split', 'indoor'], ['split'], ['inverter']], { name: '1.5 Ton 5 Star Inverter Split AC', brand: 'Daikin', model: 'FTKL50', subtype: 'Split AC', capacity_label: '1.5 Ton', capacity_value: 1.5, price: 18990, condition: 'Excellent', age_months: 28, warranty_months: 3, featured: 1, specs: { 'Compressor': 'Inverter swing', 'Refrigerant': 'R32', 'Includes': 'Indoor + outdoor unit' } }],
  ['air-conditioners', 'air-conditioners', [['window']], { name: '1.5 Ton 3 Star Window AC', brand: 'Voltas', model: '183 LZH', subtype: 'Window AC', capacity_label: '1.5 Ton', capacity_value: 1.5, price: 12490, condition: 'Very Good', age_months: 40, warranty_months: null, specs: { 'Compressor': 'Rotary', 'Refrigerant': 'R32' } }],
  ['air-conditioners', 'air-conditioners', [['inverter', 'indoor'], ['split', 'indoor']], { name: '1 Ton Inverter Split AC', brand: 'Blue Star', model: 'IC312DNU', subtype: 'Inverter AC', capacity_label: '1 Ton', capacity_value: 1, price: 15490, condition: 'Good', age_months: 44, warranty_months: 3, specs: { 'Compressor': 'Inverter rotary' } }],
  ['air-conditioners', 'air-conditioners', [['split', 'indoor'], ['split']], { name: '2 Ton 3 Star Split AC', brand: 'LG', model: 'RS-Q24ENXE', subtype: 'Split AC', capacity_label: '2 Ton', capacity_value: 2, price: 23990, condition: 'Very Good', age_months: 32, warranty_months: 3, specs: { 'Compressor': 'Dual inverter', 'Includes': 'Indoor + outdoor unit' } }],
];

/** Demo listings: always is_demo = 1 and labelled as such. Re-running attaches photos to listings that have none. */
export function seedDemo() {
  const assets = loadAssets();
  const anyProducts = db.prepare('SELECT 1 FROM products').get();
  for (const [catSlug, folder, patterns, d] of DEMO_PRODUCTS) {
    const cat = db.prepare('SELECT id, name FROM categories WHERE slug = ?').get(catSlug);
    if (!cat) continue;
    let prod = db.prepare('SELECT id, name FROM products WHERE is_demo = 1 AND brand = ? AND model = ?').get(d.brand, d.model);
    if (!prod && anyProducts && !process.argv.includes('--force-demo')) continue;
    if (!prod) {
      const id = db.prepare(`INSERT INTO products(slug, category_id, name, brand, model, subtype, capacity_label, capacity_value, price, condition, age_months,
        inspection_status, inspection_notes, warranty_months, warranty_terms, delivery_info, description, specs, is_featured, is_demo)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1)`).run(
        uniqueSlug(`${d.brand} ${d.name}`, 'products'), cat.id, d.name, d.brand, d.model, d.subtype, d.capacity_label, d.capacity_value, d.price, d.condition, d.age_months,
        'Pending', 'Demo listing — no inspection has been performed.',
        d.warranty_months, d.warranty_months ? `Demo terms: ${d.warranty_months}-month service warranty on repaired components. Final terms are set by Cool Line System per unit.` : null,
        'Delivery within Hyderabad service areas; slot confirmed by phone.',
        `DEMO LISTING — this is sample content to show how the store works. It is not real stock and the photo is a representative image, not this unit. ${d.brand} ${d.name}.`,
        JSON.stringify({ Brand: d.brand, Model: d.model, Type: d.subtype, Capacity: d.capacity_label, ...d.specs }), d.featured || 0).lastInsertRowid;
      db.prepare('INSERT INTO inventory(product_id, stock, sku) VALUES (?, 1, ?)').run(id, `DEMO-${id}`);
      prod = { id, name: d.name };
    }
    if (!db.prepare('SELECT 1 FROM product_images WHERE product_id = ?').get(prod.id)) {
      const imgs = pickImages(assets, folder, patterns, 3, d.brand);
      imgs.forEach((a, i) => db.prepare('INSERT INTO product_images(product_id, url, thumb_url, alt, sort) VALUES (?,?,?,?,?)')
        .run(prod.id, a.file, a.thumb || a.file, `Representative photo: ${a.alt || a.subject}`, i));
    }
  }
  if (!db.prepare('SELECT 1 FROM reviews WHERE is_demo = 1').get() && !db.prepare('SELECT 1 FROM reviews').get()) {
    const r = db.prepare("INSERT INTO reviews(author_name, rating, title, comment, status, is_demo) VALUES (?,?,?,?, 'approved', 1)");
    r.run('Sample review', 5, 'On-time AC service', 'Sample testimonial shown for layout purposes only. Real customer reviews will replace this once collected.');
    r.run('Sample review', 5, 'Fridge cooling restored', 'Sample testimonial shown for layout purposes only. Real customer reviews will replace this once collected.');
    r.run('Sample review', 4, 'Smooth washing machine repair', 'Sample testimonial shown for layout purposes only. Real customer reviews will replace this once collected.');
  }
}

// CLI: `npm run seed` (base) / `npm run seed:demo`
if (process.argv[1] && path.resolve(process.argv[1]).endsWith(path.join('src', 'seed.js'))) {
  const { migrate } = await import('./db.js');
  await import('dotenv/config');
  migrate();
  seedBase();
  if (process.argv.includes('--demo')) seedDemo();
  console.log('[seed] done');
}
