import nodemailer from 'nodemailer';
import { db } from '../db.js';

/**
 * Notification fan-out. In-app notifications are always stored in the DB.
 * Email is sent only when SMTP_* is configured. SMS and WhatsApp Business API
 * are NOT integrated until a provider is chosen: they are reported as
 * "not-configured" rather than pretending a message was sent.
 */
let transport = null;
function mailer() {
  if (transport !== null) return transport;
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS } = process.env;
  transport = SMTP_HOST ? nodemailer.createTransport({ host: SMTP_HOST, port: Number(SMTP_PORT || 587), secure: Number(SMTP_PORT) === 465, auth: SMTP_USER ? { user: SMTP_USER, pass: SMTP_PASS } : undefined }) : false;
  return transport;
}

export const integrationStatus = () => ({
  email: Boolean(process.env.SMTP_HOST),
  sms: Boolean(process.env.SMS_PROVIDER && process.env.SMS_API_KEY),
  whatsappApi: Boolean(process.env.WHATSAPP_API_TOKEN),
  razorpay: Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET),
  razorpayWebhook: Boolean(process.env.RAZORPAY_WEBHOOK_SECRET),
  maps: Boolean(process.env.GOOGLE_MAPS_API_KEY),
});

async function sendEmail(to, subject, text) {
  const t = mailer();
  if (!t || !to) return false;
  try {
    await t.sendMail({ from: process.env.MAIL_FROM || process.env.SMTP_USER, to, subject, text });
    return true;
  } catch (e) { console.error('[notify] email failed:', e.message); return false; }
}

/** Notify the admin/staff inbox (and the configured admin email). */
export async function notifyStaff(type, title, body, link) {
  const channels = ['in-app'];
  if (await sendEmail(process.env.ADMIN_NOTIFY_EMAIL || process.env.ADMIN_EMAIL, `[Cool Line] ${title}`, `${body || ''}\n${link || ''}`)) channels.push('email');
  db.prepare('INSERT INTO notifications(audience, user_id, type, title, body, link, channels) VALUES (?,?,?,?,?,?,?)')
    .run('staff', null, type, title, body || null, link || null, JSON.stringify(channels));
}

/** Notify one user (customer or technician). */
export async function notifyUser(userId, type, title, body, link, email) {
  const channels = ['in-app'];
  if (email && await sendEmail(email, `[Cool Line System] ${title}`, `${body || ''}`)) channels.push('email');
  if (userId) db.prepare('INSERT INTO notifications(audience, user_id, type, title, body, link, channels) VALUES (?,?,?,?,?,?,?)')
    .run('user', userId, type, title, body || null, link || null, JSON.stringify(channels));
}
