import { db, json, getSetting } from './db.js';
import { HttpError } from './util.js';

export const APPLIANCE_TYPES = ['washing-machine', 'refrigerator', 'air-conditioner'];
export const APPLIANCE_LABEL = { 'washing-machine': 'Washing Machine', refrigerator: 'Refrigerator', 'air-conditioner': 'Air Conditioner' };
export const CONDITIONS = ['Like New', 'Excellent', 'Very Good', 'Good', 'Fair'];

const imagesStmt = () => db.prepare('SELECT id, url, thumb_url, alt, sort FROM product_images WHERE product_id = ? ORDER BY sort, id');

/** Shape a product row for the public: hide unverified claims. */
export function serializeProduct(p, { withImages = true, admin = false } = {}) {
  if (!p) return null;
  const images = withImages ? imagesStmt().all(p.id) : [];
  const out = {
    id: p.id, slug: p.slug, name: p.name, brand: p.brand, model: p.model, subtype: p.subtype,
    category: { id: p.category_id, slug: p.category_slug, name: p.category_name, appliance_type: p.appliance_type },
    capacity_label: p.capacity_label, capacity_value: p.capacity_value,
    price: p.price,
    reference_price: (admin || p.reference_price_verified) ? p.reference_price : null,
    condition: p.condition,
    energy_rating: (admin || p.energy_rating_verified) ? p.energy_rating : null,
    age_months: p.age_months, inspection_status: p.inspection_status, inspection_notes: p.inspection_notes,
    warranty_months: p.warranty_months, warranty_terms: p.warranty_terms,
    delivery_info: p.delivery_info, location: p.location, description: p.description,
    specs: json(p.specs, {}), status: p.status, stock: p.stock ?? 0, sku: admin ? p.sku : undefined,
    is_featured: !!p.is_featured, is_demo: !!p.is_demo,
    image: images[0] || null, images,
    rating: p.review_count ? { average: Math.round(p.review_avg * 10) / 10, count: p.review_count } : null,
    seo_title: p.seo_title, seo_description: p.seo_description,
    created_at: p.created_at, updated_at: p.updated_at,
  };
  if (admin) Object.assign(out, { reference_price_verified: !!p.reference_price_verified, energy_rating_verified: !!p.energy_rating_verified });
  return out;
}

export const PRODUCT_SELECT = `
  SELECT p.*, c.slug AS category_slug, c.name AS category_name, c.appliance_type,
         i.stock, i.sku,
         (SELECT COUNT(*) FROM reviews r WHERE r.product_id = p.id AND r.status = 'approved' AND r.is_demo = 0) AS review_count,
         (SELECT AVG(rating) FROM reviews r WHERE r.product_id = p.id AND r.status = 'approved' AND r.is_demo = 0) AS review_avg
  FROM products p JOIN categories c ON c.id = p.category_id LEFT JOIN inventory i ON i.product_id = p.id`;

export function getProduct(idOrSlug, { admin = false } = {}) {
  const row = db.prepare(`${PRODUCT_SELECT} WHERE ${/^\d+$/.test(String(idOrSlug)) ? 'p.id' : 'p.slug'} = ?`).get(idOrSlug);
  if (!row || (!admin && row.status === 'hidden')) return null;
  return serializeProduct(row, { admin });
}

/** Is this product purchasable right now? Throws a user-facing error otherwise. */
export function assertPurchasable(p, qty = 1) {
  if (!p || p.status === 'hidden') throw new HttpError(404, 'Product not found');
  if (p.status !== 'available') throw new HttpError(409, `${p.name} is no longer available`);
  if ((p.stock ?? 0) < qty) throw new HttpError(409, `Only ${p.stock ?? 0} unit(s) of ${p.name} in stock`);
  if (p.is_demo && !demoOrdersAllowed()) throw new HttpError(409, `${p.name} is a demo listing and cannot be ordered`);
}

export const demoOrdersAllowed = () => process.env.NODE_ENV !== 'production' && getSetting('allow_demo_orders', true) === true;

/** Coupon validation shared by cart and checkout. Returns { discount, coupon } */
export function evaluateCoupon(code, subtotal) {
  if (!code) return { discount: 0, coupon: null };
  const c = db.prepare('SELECT * FROM coupons WHERE code = ? AND is_active = 1').get(code);
  const now = new Date().toISOString();
  if (!c) throw new HttpError(400, 'This coupon code is not valid');
  if (c.starts_at && now < c.starts_at) throw new HttpError(400, 'This coupon is not active yet');
  if (c.ends_at && now > c.ends_at) throw new HttpError(400, 'This coupon has expired');
  if (c.usage_limit != null && c.used_count >= c.usage_limit) throw new HttpError(400, 'This coupon has reached its usage limit');
  if (subtotal < c.min_order) throw new HttpError(400, `Coupon needs a minimum order of ₹${c.min_order.toLocaleString('en-IN')}`);
  let discount = c.type === 'percent' ? Math.floor(subtotal * c.value / 100) : c.value;
  if (c.max_discount != null) discount = Math.min(discount, c.max_discount);
  return { discount: Math.min(discount, subtotal), coupon: c };
}

export function isServiceable(pincode) {
  return !!db.prepare('SELECT 1 FROM service_areas WHERE pincode = ? AND is_active = 1').get(String(pincode || '').trim());
}
