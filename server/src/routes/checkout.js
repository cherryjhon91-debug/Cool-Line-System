import { Router } from 'express';
import { z } from 'zod';
import { db, json } from '../db.js';
import { ah, parse, HttpError, makeRef } from '../util.js';
import { requireAuth } from '../auth.js';
import { isServiceable, demoOrdersAllowed } from '../catalog.js';
import { buildCart, orderDetail, cancelOrder } from './account.js';
import { razorpayEnabled, createRazorpayOrder, verifyPaymentSignature, verifyWebhookSignature } from '../services/razorpay.js';
import { notifyStaff, notifyUser } from '../services/notify.js';

export const checkoutRouter = Router();
checkoutRouter.use(requireAuth);

checkoutRouter.post('/', ah(async (req, res) => {
  const b = parse(z.object({ address_id: z.coerce.number().int().positive(), payment_method: z.enum(['cod', 'razorpay']), notes: z.string().trim().max(500).optional() }), req.body);
  const cart = buildCart(req.user.id);
  if (!cart.items.length) throw new HttpError(400, 'Your cart is empty');
  const bad = cart.items.find(i => i.problem);
  if (bad) throw new HttpError(409, bad.problem);
  if (cart.coupon_error) throw new HttpError(409, `Coupon: ${cart.coupon_error}`);
  const addr = db.prepare('SELECT * FROM addresses WHERE id = ? AND user_id = ?').get(b.address_id, req.user.id);
  if (!addr) throw new HttpError(400, 'Please choose a delivery address');
  if (!isServiceable(addr.pincode)) throw new HttpError(422, `We do not deliver to PIN code ${addr.pincode} yet.`);
  if (b.payment_method === 'razorpay' && !razorpayEnabled()) throw new HttpError(422, 'Online payment is not available yet. Please choose Cash on Delivery.');
  const isDemo = cart.items.some(i => i.product.is_demo);
  if (isDemo && !demoOrdersAllowed()) throw new HttpError(409, 'Demo listings cannot be ordered');

  const ref = makeRef('CLS-O', 'orders');
  const orderId = db.transaction(() => {
    const snap = JSON.stringify({ name: addr.name, phone: addr.phone, line1: addr.line1, line2: addr.line2, landmark: addr.landmark, area: addr.area, city: addr.city, state: addr.state, pincode: addr.pincode, lat: addr.lat, lng: addr.lng });
    const id = db.prepare(`INSERT INTO orders(ref, user_id, payment_method, subtotal, discount, delivery_fee, total, coupon_code, shipping_address, notes, is_demo)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(ref, req.user.id, b.payment_method, cart.subtotal, cart.discount, cart.delivery_fee, cart.total, cart.coupon?.code || null, snap, b.notes || null, isDemo ? 1 : 0).lastInsertRowid;
    for (const it of cart.items) {
      // Atomic stock decrement: fails if another order took the last unit.
      const ok = db.prepare("UPDATE inventory SET stock = stock - ?, updated_at = CURRENT_TIMESTAMP WHERE product_id = ? AND stock >= ?").run(it.qty, it.product.id, it.qty).changes;
      if (!ok) throw new HttpError(409, `${it.product.name} just went out of stock`);
      db.prepare("UPDATE products SET status = 'reserved', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND (SELECT stock FROM inventory WHERE product_id = ?) = 0").run(it.product.id, it.product.id);
      db.prepare('INSERT INTO order_items(order_id, product_id, name, brand, model, image, price, qty) VALUES (?,?,?,?,?,?,?,?)')
        .run(id, it.product.id, it.product.name, it.product.brand, it.product.model, it.product.image?.thumb_url || it.product.image?.url || null, it.product.price, it.qty);
    }
    if (cart.coupon) db.prepare('UPDATE coupons SET used_count = used_count + 1 WHERE code = ?').run(cart.coupon.code);
    db.prepare('INSERT INTO order_status_history(order_id, status, note, actor_id) VALUES (?,?,?,?)').run(id, 'Placed', b.payment_method === 'cod' ? 'Order placed — cash on delivery' : 'Order placed — awaiting online payment', req.user.id);
    db.prepare('DELETE FROM cart_items WHERE cart_id = (SELECT id FROM carts WHERE user_id = ?)').run(req.user.id);
    db.prepare('UPDATE carts SET coupon_code = NULL WHERE user_id = ?').run(req.user.id);
    return id;
  })();

  let razorpay = null;
  if (b.payment_method === 'razorpay') {
    try { razorpay = await startRazorpay(orderId); }
    catch (e) {
      cancelOrder(db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId), null, 'Payment gateway error: ' + e.message);
      throw new HttpError(502, 'Could not start online payment. Your order was not placed; please try again or use Cash on Delivery.');
    }
  } else {
    await notifyStaff('order', `New order ${ref} (COD)`, `₹${cart.total.toLocaleString('en-IN')} — ${req.user.name}`, `/admin/orders/${orderId}`);
    await notifyUser(req.user.id, 'order', `Order ${ref} placed`, 'We will call you to confirm delivery.', `/account/orders/${ref}`, req.user.email);
  }
  res.status(201).json({ order: orderDetail(db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId)), razorpay });
}));

async function startRazorpay(orderId) {
  const o = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
  const rzOrder = await createRazorpayOrder(o.total, o.ref, { order_ref: o.ref });
  db.prepare("INSERT INTO payments(order_id, provider, provider_order_id, amount, status, raw) VALUES (?,?,?,?,?,?)").run(o.id, 'razorpay', rzOrder.id, o.total, 'created', JSON.stringify(rzOrder));
  return { key_id: process.env.RAZORPAY_KEY_ID, order_id: rzOrder.id, amount: rzOrder.amount, currency: rzOrder.currency, order_ref: o.ref };
}

/** Retry payment for an unpaid online order. */
checkoutRouter.post('/:ref/retry-payment', ah(async (req, res) => {
  const o = db.prepare('SELECT * FROM orders WHERE ref = ? AND user_id = ?').get(req.params.ref, req.user.id);
  if (!o) throw new HttpError(404, 'Order not found');
  if (o.payment_method !== 'razorpay' || !['pending', 'failed'].includes(o.payment_status) || o.status === 'Cancelled') throw new HttpError(409, 'This order does not need payment');
  if (!razorpayEnabled()) throw new HttpError(422, 'Online payment is not configured');
  res.json({ razorpay: await startRazorpay(o.id) });
}));

/** Called by the browser after Razorpay Checkout succeeds. Signature is verified server-side. */
checkoutRouter.post('/verify', ah(async (req, res) => {
  const b = parse(z.object({ razorpay_order_id: z.string().min(5), razorpay_payment_id: z.string().min(5), razorpay_signature: z.string().min(10) }), req.body);
  const pay = db.prepare("SELECT p.*, o.user_id, o.ref FROM payments p JOIN orders o ON o.id = p.order_id WHERE p.provider = 'razorpay' AND p.provider_order_id = ?").get(b.razorpay_order_id);
  if (!pay || pay.user_id !== req.user.id) throw new HttpError(404, 'Payment not found');
  if (!razorpayEnabled() || !verifyPaymentSignature(b.razorpay_order_id, b.razorpay_payment_id, b.razorpay_signature)) {
    markPaymentFailed(b.razorpay_order_id, 'Signature verification failed', b.razorpay_payment_id);
    throw new HttpError(400, 'Payment could not be verified. If money was debited it will be reconciled or refunded.');
  }
  markPaid(b.razorpay_order_id, b.razorpay_payment_id, b);
  await notifyStaff('payment', `Payment received for ${pay.ref}`, `₹${pay.amount.toLocaleString('en-IN')} via Razorpay`, `/admin/orders/${pay.order_id}`);
  res.json(orderDetail(db.prepare('SELECT * FROM orders WHERE id = ?').get(pay.order_id)));
}));

/** Called by the browser when Razorpay reports a failure or the customer closes the popup. */
checkoutRouter.post('/failed', ah(async (req, res) => {
  const b = parse(z.object({ razorpay_order_id: z.string().min(5), reason: z.string().max(300).optional(), razorpay_payment_id: z.string().optional() }), req.body);
  const pay = db.prepare("SELECT p.*, o.user_id FROM payments p JOIN orders o ON o.id = p.order_id WHERE p.provider_order_id = ?").get(b.razorpay_order_id);
  if (!pay || pay.user_id !== req.user.id) throw new HttpError(404, 'Payment not found');
  markPaymentFailed(b.razorpay_order_id, b.reason || 'Payment not completed', b.razorpay_payment_id);
  res.json({ ok: true });
}));

function markPaid(providerOrderId, paymentId, raw) {
  db.transaction(() => {
    const pay = db.prepare('SELECT * FROM payments WHERE provider_order_id = ?').get(providerOrderId);
    if (!pay || pay.status === 'paid') return;
    db.prepare("UPDATE payments SET status = 'paid', provider_payment_id = ?, raw = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(paymentId, JSON.stringify(raw), pay.id);
    const o = db.prepare('SELECT * FROM orders WHERE id = ?').get(pay.order_id);
    db.prepare("UPDATE orders SET payment_status = 'paid', status = CASE WHEN status = 'Placed' THEN 'Confirmed' ELSE status END, updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(o.id);
    db.prepare('INSERT INTO order_status_history(order_id, status, note) VALUES (?,?,?)').run(o.id, o.status === 'Placed' ? 'Confirmed' : o.status, `Payment received (Razorpay ${paymentId})`);
  })();
}
function markPaymentFailed(providerOrderId, reason, paymentId) {
  db.transaction(() => {
    const pay = db.prepare('SELECT * FROM payments WHERE provider_order_id = ?').get(providerOrderId);
    if (!pay || pay.status === 'paid') return;
    db.prepare("UPDATE payments SET status = 'failed', failure_reason = ?, provider_payment_id = COALESCE(?, provider_payment_id), updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(reason, paymentId || null, pay.id);
    db.prepare("UPDATE orders SET payment_status = 'failed', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND payment_status != 'paid'").run(pay.order_id);
  })();
}

/**
 * Razorpay webhook (configure in Razorpay Dashboard → Webhooks with RAZORPAY_WEBHOOK_SECRET).
 * Mounted with express.raw() so the exact body bytes are verified.
 */
export async function razorpayWebhook(req, res) {
  const raw = req.body instanceof Buffer ? req.body : Buffer.from('');
  if (!verifyWebhookSignature(raw, req.get('X-Razorpay-Signature'))) return res.status(400).json({ error: 'Invalid signature' });
  const evt = json(raw.toString('utf8'), {});
  const entity = evt.payload?.payment?.entity;
  try {
    if (evt.event === 'payment.captured' || evt.event === 'order.paid') { if (entity?.order_id) markPaid(entity.order_id, entity.id, evt); }
    else if (evt.event === 'payment.failed') { if (entity?.order_id) markPaymentFailed(entity.order_id, entity.error_description || 'Payment failed', entity.id); }
    else if (evt.event === 'refund.processed') {
      const refund = evt.payload?.refund?.entity;
      const pay = refund && db.prepare('SELECT * FROM payments WHERE provider_payment_id = ?').get(refund.payment_id);
      if (pay) {
        db.prepare("UPDATE payments SET status = 'refunded', refund_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(refund.id, pay.id);
        if (pay.order_id) db.prepare("UPDATE orders SET payment_status = 'refunded', updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(pay.order_id);
      }
    }
  } catch (e) { console.error('[webhook]', e); }
  res.json({ ok: true });
}
