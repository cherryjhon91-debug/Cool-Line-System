# Deployment

The simplest reliable set-up is **one Node.js server**:
- the API serves the built website from `client/dist` as well as `/api`;
- SQLite and uploaded images sit on the same persistent disk.

This suits a single-location business comfortably, with thousands of products and bookings.

## 1. Server requirements
- Linux VPS (or any host with a **persistent disk**), Node.js 20+ and about 1 GB RAM.
- HTTPS in front: Nginx or Caddy as a reverse proxy, or the host's own TLS.
- Your domain pointing at the server.

## 2. Build and configure
```bash
git clone <your repo> coolline && cd coolline
npm install && npm install --prefix client && npm install --prefix server
npm run build                       # builds client/dist
cp server/.env.example server/.env  # then edit, see below
```

Required `server/.env` values for production:

| Variable | Value |
|---|---|
| `NODE_ENV` | `production` (secure cookies, CSP on, demo orders blocked, dev technician not created) |
| `PORT` | e.g. `4000` |
| `JWT_SECRET` | 48+ random characters, e.g. `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`. The server refuses to start if it is weak |
| `PUBLIC_SITE_URL` | `https://www.yourdomain.in` (used in the sitemap, canonical links and emails) |
| `CLIENT_ORIGIN` | the same URL (CORS) |
| `TRUST_PROXY` | `1` when behind Nginx/Caddy, so rate limits see the real client IP |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | the first admin account, created on first start only. Change the password after logging in |
| `SEED_DEMO` | `false` |
| `DEV_TECHNICIAN_*` | leave empty |
| Razorpay, SMTP and others | see [CREDENTIALS.md](CREDENTIALS.md) |

Optional: `DATABASE_PATH` (default `server/data/coolline.db`) and `UPLOAD_DIR` (default `server/uploads`). Point both at the persistent disk.

## 3. Run as a service
```bash
npm start            # = node server/src/index.js in production mode
```
Keep it running with systemd or pm2, for example `pm2 start "npm start" --name coolline && pm2 save`.

Nginx example:
```nginx
server {
  server_name www.yourdomain.in;
  client_max_body_size 20m;           # image uploads
  location / { proxy_pass http://127.0.0.1:4000; proxy_set_header Host $host;
               proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for; proxy_set_header X-Forwarded-Proto $scheme; }
  # + certbot-managed TLS
}
```

## 4. Razorpay webhook
In the Razorpay Dashboard → Webhooks:
- **URL:** `https://www.yourdomain.in/api/payments/webhook`
- **Secret:** the same value as `RAZORPAY_WEBHOOK_SECRET`
- **Events:** `payment.captured`, `payment.failed`, `order.paid`, `refund.processed`

Test it in Razorpay **test mode** first (test keys, test card `4111 1111 1111 1111`). Switch to live keys only after a full test order, a failure and a refund have each worked.

## 5. Before launch checklist
1. **Admin → Content:**
   - Enter the real phone, WhatsApp number, email, address, hours and GSTIN.
   - Tick **Business details verified**. This also enables the LocalBusiness search schema.
2. **Admin → Products:**
   - Delete the 12 DEMO listings.
   - Add real units with real photos, inspection status, warranty and stock.
3. **Admin → Reviews:** delete the 3 SAMPLE testimonials, and add genuine ones only with the customer's consent.
4. **Admin → Service areas, and Settings → Repair charges / Delivery:** confirm the real PIN codes, prices and delivery charges.
5. **Privacy policy and Terms:** have them reviewed. They are templates.
6. **Admin → Users:** create staff and technician accounts, and change the admin password.
7. **Payments and email:**
   - Set the Razorpay keys and do a live ₹1 test, then refund it.
   - Set SMTP and confirm booking emails arrive.
8. **Search engines:** submit `https://www.yourdomain.in/sitemap.xml` in Google Search Console.

## 6. Backups
Everything that matters is in two places:
- `server/data/coolline.db`: back it up with SQLite's online backup, which is safe while the server is running: `sqlite3 server/data/coolline.db ".backup '/backups/coolline-$(date +%F).db'"`. Run it daily from cron.
- `server/uploads/`: rsync it to off-server storage.

## 7. Migrating to PostgreSQL later
The schema is plain SQL in `server/migrations/`. Every query goes through `db.prepare(...)` with `?` parameters in the route files. To move:
1. Port `001_init.sql`: `INTEGER PRIMARY KEY AUTOINCREMENT` becomes `SERIAL`/`IDENTITY`, `TEXT` timestamps become `TIMESTAMPTZ`, and JSON columns become `JSONB`.
2. Replace `better-sqlite3` with `pg` behind a small wrapper that keeps the `prepare().get/all/run` shape, and turn `db.transaction` into `BEGIN/COMMIT`.
3. Copy the data with `pgloader`.

This is only worth doing when you need several app servers or managed database hosting.

## 8. Updating
```bash
git pull && npm install --prefix client && npm install --prefix server && npm run build && pm2 restart coolline
```
New migrations in `server/migrations/` apply automatically on start.
