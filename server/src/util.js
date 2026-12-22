import crypto from 'node:crypto';
import { db } from './db.js';

export class HttpError extends Error {
  constructor(status, message, details) { super(message); this.status = status; this.details = details; }
}

/** Wrap an async route so thrown errors reach the error handler. */
export const ah = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

/** Parse with a zod schema or throw a 400 with field errors. */
export function parse(schema, data) {
  const r = schema.safeParse(data);
  if (!r.success) throw new HttpError(400, 'Please check the highlighted fields', r.error.flatten().fieldErrors);
  return r.data;
}

/** Human-friendly unique reference, e.g. CLS-R-7K3Q9P */
export function makeRef(prefix, table) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (;;) {
    let s = '';
    const bytes = crypto.randomBytes(6);
    for (const b of bytes) s += alphabet[b % alphabet.length];
    const ref = `${prefix}-${s}`;
    if (!db.prepare(`SELECT 1 FROM ${table} WHERE ref = ?`).get(ref)) return ref;
  }
}

export function slugify(s) {
  return String(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'item';
}

export function uniqueSlug(base, table, ignoreId = null) {
  let slug = slugify(base), n = 1;
  while (db.prepare(`SELECT 1 FROM ${table} WHERE slug = ? AND (? IS NULL OR id != ?)`).get(slug, ignoreId, ignoreId)) slug = `${slugify(base)}-${++n}`;
  return slug;
}

export function audit(req, action, entity, entityId, details) {
  db.prepare('INSERT INTO audit_logs(actor_id, actor_role, action, entity, entity_id, details, ip) VALUES (?,?,?,?,?,?,?)')
    .run(req.user?.id ?? null, req.user?.role ?? null, action, entity, entityId == null ? null : String(entityId), details ? JSON.stringify(details) : null, req.ip);
}

export const inr = n => '₹' + Number(n || 0).toLocaleString('en-IN');
