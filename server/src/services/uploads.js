import multer from 'multer';
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ROOT, db } from '../db.js';
import { HttpError } from '../util.js';

export const UPLOAD_DIR = process.env.UPLOAD_DIR ? path.resolve(process.env.UPLOAD_DIR) : path.join(ROOT, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const ALLOWED = new Set(['image/jpeg', 'image/png', 'image/webp']);

/** Files are held in memory (max 8 MB each), then re-encoded by sharp. */
export const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024, files: 10 },
  fileFilter: (_req, file, cb) => ALLOWED.has(file.mimetype) ? cb(null, true) : cb(new HttpError(400, 'Only JPEG, PNG or WebP images are allowed')),
});

/**
 * Decode + re-encode every upload to WebP. This validates the file really is an
 * image (sharp rejects anything else), strips EXIF/GPS metadata, normalises
 * orientation and size, and produces a thumbnail. Original bytes are never
 * written to disk, so a disguised script can never be served.
 */
export async function saveImage(file, folder = 'library', userId = null) {
  const safeFolder = folder.replace(/[^a-z0-9-]/gi, '') || 'library';
  const dir = path.join(UPLOAD_DIR, safeFolder);
  fs.mkdirSync(dir, { recursive: true });
  const id = crypto.randomBytes(10).toString('hex');
  let meta;
  try {
    const img = sharp(file.buffer, { failOn: 'error', limitInputPixels: 50e6 }).rotate();
    meta = await img.clone().resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true }).webp({ quality: 82 }).toFile(path.join(dir, `${id}.webp`));
    await img.clone().resize({ width: 480, height: 480, fit: 'inside', withoutEnlargement: true }).webp({ quality: 75 }).toFile(path.join(dir, `${id}-sm.webp`));
  } catch {
    throw new HttpError(400, 'That file could not be read as an image');
  }
  const url = `/uploads/${safeFolder}/${id}.webp`, thumb = `/uploads/${safeFolder}/${id}-sm.webp`;
  db.prepare('INSERT INTO media(url, thumb_url, original_name, width, height, size, folder, uploaded_by) VALUES (?,?,?,?,?,?,?,?)')
    .run(url, thumb, file.originalname?.slice(0, 120) || null, meta.width, meta.height, meta.size, safeFolder, userId);
  return { url, thumb_url: thumb, width: meta.width, height: meta.height };
}
