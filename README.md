# Cool Line System — website, store and operations platform

Appliance repair (washing machines, refrigerators, air conditioners) and pre-owned appliance sales for Hyderabad, Telangana.

This is a full-stack application, not a mock-up. Every form, cart, order, booking, dashboard number and status lives in the database and is served by the API.

| Part | Technology |
|---|---|
| Website | React 18 + Vite 6, React Router, Framer Motion, lucide icons, hand-written CSS design system |
| API | Node.js + Express 4, zod validation, JWT session in an httpOnly cookie, helmet, rate limiting, multer + sharp image pipeline |
| Database | SQLite (better-sqlite3, WAL mode) with versioned SQL migrations in `server/migrations/` |
| Payments | Razorpay (order creation, signature verification, webhook, refunds). Active only once keys are set |
| Notifications | Always stored in the database (shown in the admin and customer dashboards). Email is sent via SMTP once configured |

More documentation:
- [docs/API.md](docs/API.md): every endpoint
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md): going live, backups, PostgreSQL
- [docs/TESTING.md](docs/TESTING.md): what was tested and the results
- [docs/CREDENTIALS.md](docs/CREDENTIALS.md): every account and key needed before launch, and what still needs real business information

---

## 1. Run it locally

Requirements: **Node.js 20 or newer** (tested on Node 24) and npm.

```bash
# one-time install (root, website, API)
npm install
npm install --prefix client
npm install --prefix server

# create the API configuration and edit it
cp server/.env.example server/.env      # Windows: copy server\.env.example server\.env
#   set JWT_SECRET (long random string), ADMIN_EMAIL and ADMIN_PASSWORD

# start the API (port 4000) and website (port 5173) together
npm run dev
```

Open **http://localhost:5173**. The website forwards `/api`, `/uploads` and `/sitemap.xml` to the API, so cookies stay same-origin.

On first start the API:
1. creates `server/data/coolline.db` and runs all migrations;
2. seeds the base data: roles, the 10 repair statuses, the 3 categories, starter Hyderabad PIN codes, repair charge rows marked "quoted after inspection", default settings, and the admin account from `ADMIN_EMAIL`/`ADMIN_PASSWORD`;
3. if `SEED_DEMO=true`, adds **12 demo listings and 3 sample testimonials**. They are clearly labelled DEMO / SAMPLE on the site and excluded from revenue. Set `SEED_DEMO=false` and delete or hide them in Admin → Products before going live.

**OneDrive:** if the project lives inside OneDrive, syncing touches files and `npm run dev` restarts the API repeatedly. Move the project outside OneDrive, or run the API with `node src/index.js` inside `server/`.

Native modules: `better-sqlite3` and `sharp` download prebuilt binaries. If npm skips their install scripts (npm's "allow-scripts" policy), run `npm approve-scripts better-sqlite3 sharp` and then `npm rebuild` inside `server/`.

### Logins (local development)

| Portal | URL | Account |
|---|---|---|
| Admin dashboard | http://localhost:5173/staff-login → `/admin` | `ADMIN_EMAIL` / `ADMIN_PASSWORD` from `server/.env` |
| Technician portal | http://localhost:5173/staff-login → `/technician` | `DEV_TECHNICIAN_EMAIL` / `DEV_TECHNICIAN_PASSWORD` (created only when `NODE_ENV` is not `production`) |
| Customer | http://localhost:5173/register | sign up with any email and mobile number |

Staff accounts (role **staff**) and real technicians are created in Admin → Users / Technicians. Staff permissions are editable in Admin → Users.

### Scripts

| Where | Command | What it does |
|---|---|---|
| root | `npm run dev` | API + website with live reload |
| root | `npm run build` | production build of the website into `client/dist` |
| root | `npm start` | API in production mode; also serves `client/dist` |
| server | `npm test` | end-to-end API tests on a throwaway database (see docs/TESTING.md) |
| server | `npm run seed` | re-run the idempotent base seed |
| server | `npm run seed:demo` | add demo listings, and attach photos to demo listings that have none |

---

## 2. What is in the product

**Public website.** Cinematic intro (once per visit, skipped for reduced-motion users), home page with a warm-lit showroom hero, services, categories, "Why choose us", 5-step how-it-works, featured stock, testimonials, PIN-code service-area checker and call-to-action. It also has:
- the three repair service pages, each with common problems, charges and gallery;
- the pre-owned store, filterable by category, brand, type, capacity, condition, price, location and availability, with sorting and pagination;
- product detail pages with zoom gallery, lightbox, specs, inspection, warranty and reviews;
- booking a repair with a photo upload, and tracking a booking;
- About, Contact, Privacy, Terms, Image Credits and a 404 page.


**Customers.**
- Registration and login.
- Profile and addresses, with a serviceability check and an optional map pin.
- Cart with live stock checks, wishlist and coupons.
- Checkout with Cash on Delivery, or Razorpay when configured.
- Order tracking, cancellation and HTML invoices.
- Their repair bookings, payments, support requests and notifications.

A guest booking is linked to the account automatically when the customer registers with the same mobile number.

**Repair workflow.**
1. Booking → reference `CLS-R-…`; staff are notified.
2. Admin assigns a technician.
3. The technician updates the status (on the way, inspection completed, …), adds notes and photos, and sends an estimate.
4. Admin approves or rejects the estimate.
5. The technician completes the job and records the payment.

The customer sees the full timeline on the tracking page. The ten statuses are editable in Admin → Settings.

**Technician portal** (`/technician`). Technicians see only jobs assigned to them, with the customer's phone, directions and the history. They cannot see revenue, other jobs or internal admin notes.

**Admin dashboard** (`/admin`), 20 modules:
- Dashboard (live counts and revenue from paid, non-demo orders), Products, Categories, Inventory, Orders, Repair bookings, Technicians, Customers, Payments (refunds), Service areas, Reviews and testimonials, Coupons, Reports.
- Content (company details, hero text, home sections, banners, SEO per page), Media library, Notifications, Support, Users and permissions, Settings (repair charges, booking statuses, delivery, demo mode) and Audit log.

Access is role-based:
- **Admin** has everything.
- **Staff** have an editable permission list; by default no payments, reports, users, settings or audit.
- **Technician** has the technician portal only.

Every admin change is written to the audit log.

**Security.**
- bcrypt password hashes (cost 12) and a JWT in an httpOnly SameSite cookie.
- A CSRF header check on every state-changing request.
- zod validation on every input and parameterised SQL throughout.
- Helmet headers and rate limits, stricter on login and booking.
- Image uploads are type-checked, re-encoded to WebP by sharp with metadata stripped, and size-limited.
- Generic login errors with timing equalisation, and no secrets in code.
- In production the server refuses to start with a weak `JWT_SECRET`.

**SEO.**
- Per-page title, description, canonical and Open Graph tags, which can be overridden in Admin → Content → SEO.
- `/sitemap.xml` generated from live products, and `robots.txt`.
- Product structured data for real (non-demo) listings.
- The **LocalBusiness** schema is published only after an admin ticks "business details verified".

---

## 3. Honest status: what needs real-world input

These are deliberately **not** faked. Each is listed in [docs/CREDENTIALS.md](docs/CREDENTIALS.md).

- **Business details:**
  - The phone (`+91 90000 00000`), email (`hello@example.com`) and address are placeholders and are flagged as such in Admin → Content.
  - Enter the real ones there, then tick *business details verified*.
- **Inventory:** the 12 listings are demo content, labelled DEMO everywhere and blocked from checkout in production.
- **Testimonials:** the 3 testimonials are labelled SAMPLE. Add genuine reviews in Admin → Reviews.
- **Razorpay:**
  - The code is complete, but it was **not** tested against Razorpay, because no keys were supplied.
  - Until keys are set, checkout offers Cash on Delivery only.
- **Email:** implemented with nodemailer and inactive until `SMTP_*` is set.
- **SMS/OTP and the WhatsApp Business API:** not connected, because each needs a provider account. The dashboard shows them as "not configured". WhatsApp enquiry buttons use ordinary `wa.me` links, which need no API.
- **Maps:** addresses can store a browser geolocation pin and the technician gets a Google Maps directions link. An embedded map would need `GOOGLE_MAPS_API_KEY`.
- **Service areas and repair charges:**
  - 14 starter Hyderabad PIN codes are seeded. Confirm or edit them in Admin → Service areas.
  - Repair charges show "Quoted after inspection" until real prices are entered.

### Images

All site photography is in `client/public/assets/<folder>/`. Every image is WebP with a 480px `-sm.webp` thumbnail, lazy-loaded, and has alt text.
- `credits.json`: 44 licensed photographs (CC0, public domain, CC BY, CC BY-SA) from Wikimedia Commons and Openverse, with author, licence and source. Attribution is shown on `/image-credits`, which is linked from the footer.
- `generated.json`: 6 AI-generated images supplied by the owner (two hero images including the warm-lit showroom used as the hero background, three banners, exploded washer). Brand logos were blurred. They are listed as AI-generated on the credits page.
- **Demo listings use representative photos.** The product page says so. Replace them by uploading real photos of each unit in Admin → Products → Images; uploads go to `server/uploads/`.
- Folder layout: `hero/`, `washing-machines/`, `refrigerators/`, `air-conditioners/`, `technicians/`, `repair-services/`, `assembly/`, `banners/`, `icons/`.

The technician and repair photos are licensed stock photos, not Cool Line staff. Replace them with your own team photos when available.

### Deviations from the brief
- **SQLite instead of PostgreSQL/Prisma.** PostgreSQL is not installed on the development machine.
  - SQLite with WAL is reliable for a single-server deployment of this size, and the schema is plain SQL that ports directly.
  - See docs/DEPLOYMENT.md for moving to PostgreSQL.
- **Plain CSS design system instead of Tailwind.** The existing project used plain CSS, and this keeps a single styling approach.

### Project layout
```
client/                 React website
  public/assets/        photography (+ credits.json, generated.json), robots.txt
  src/pages/            public, account, commerce, booking, technician pages
  src/admin/            admin dashboard modules
server/
  migrations/           SQL schema (001_init.sql …)
  src/routes/           public, auth, account, checkout, technician, admin
  src/services/         razorpay, notify (email), uploads (sharp)
  src/seed.js           base + demo seed
  test/api.test.js      end-to-end API tests
  data/                 SQLite database (created at runtime; back this up)
  uploads/              uploaded images (created at runtime; back this up)
docs/                   API, deployment, testing, credentials
```

`client/public/products/` (SVGs from the earlier version) is no longer used. It could not be deleted automatically because the folder was locked by OneDrive, so it is safe to delete by hand.

### Design decisions
- **No 3D models.** Interactive Three.js models were built and then removed at the owner's request in favour of real photography. This also removed about 900 KB of JavaScript.
