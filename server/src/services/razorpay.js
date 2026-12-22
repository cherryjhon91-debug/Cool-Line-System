import crypto from 'node:crypto';
import Razorpay from 'razorpay';

/**
 * Razorpay integration. Active only when RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET
 * are set. Without them the API reports online payment as unavailable; it never
 * marks anything as paid.
 */
let client = null;
export const razorpayEnabled = () => Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
function rz() {
  if (!razorpayEnabled()) throw new Error('Razorpay is not configured');
  if (!client) client = new Razorpay({ key_id: process.env.RAZORPAY_KEY_ID, key_secret: process.env.RAZORPAY_KEY_SECRET });
  return client;
}

/** amount in rupees -> Razorpay order (amount in paise). */
export function createRazorpayOrder(amountRupees, receipt, notes = {}) {
  return rz().orders.create({ amount: Math.round(amountRupees * 100), currency: 'INR', receipt, notes });
}

const safeEqual = (a, b) => {
  const A = Buffer.from(String(a)), B = Buffer.from(String(b));
  return A.length === B.length && crypto.timingSafeEqual(A, B);
};

/** Checkout handler signature: HMAC_SHA256(order_id|payment_id, key_secret) */
export function verifyPaymentSignature(orderId, paymentId, signature) {
  const expected = crypto.createHmac('sha256', process.env.RAZORPAY_KEY_SECRET).update(`${orderId}|${paymentId}`).digest('hex');
  return safeEqual(expected, signature);
}

/** Webhook signature: HMAC_SHA256(raw body, webhook secret) */
export function verifyWebhookSignature(rawBody, signature) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret || !signature) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  return safeEqual(expected, signature);
}

/** Refund-ready: issue a (full or partial) refund for a captured payment. */
export function refundPayment(paymentId, amountRupees) {
  return rz().payments.refund(paymentId, amountRupees ? { amount: Math.round(amountRupees * 100) } : {});
}
