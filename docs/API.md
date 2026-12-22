# Cool Line System API reference

Base URL is `/api`. In development the website on :5173 proxies it to the API on :4000.

## Conventions

- **Auth:** a session cookie `cls_session` (httpOnly, SameSite=Lax, Secure in production), set by `/auth/login` or `/auth/register`.
- **CSRF:** every non-GET request must send the header `X-Requested-With: CoolLine`. If it is missing the API returns 403. The Razorpay webhook is exempt and is verified by its HMAC signature instead.
- **Bodies:** JSON (`Content-Type: application/json`). Image uploads use `multipart/form-data`.
- **Errors:** `{ "error": "message", "details": { field: ["…"] } }`. The status codes are:

| Code | Meaning |
|---|---|
| 400 | validation failed |
| 401 | not signed in |
| 403 | no permission |
| 404 | not found |
| 409 | conflict (stock, status) |
| 422 | not serviceable, or not configured |
| 429 | rate limited |

- **Rate limits:**

| Scope | Limit |
|---|---|
| All `/api` routes | 600 requests per 15 min per IP |
| Login and register | 20 per 15 min |
| Bookings and contact | 15 per hour |

- **Money:** values are rupees (numbers). Razorpay amounts are converted to paise on the server.

## Health and SEO

| Method | Path | Notes |
|---|---|---|
| GET | `/api/health` | `{status, db, time}` |
| GET | `/sitemap.xml` | static pages + every visible product |

## Public: `/api`

| Method | Path | Notes |
|---|---|---|
| GET | `/site` | public settings (company, hero, home sections, social), categories, active banners, SEO overrides, integration status, `razorpayKeyId` (null when not configured) |
| GET | `/service-areas` | active PIN codes |
| GET | `/service-areas/check/:pincode` | `{serviceable, area?}` |
| GET | `/repair-charges?type=washing-machine\|refrigerator\|air-conditioner` | active charges (`price_from` null means quoted after inspection) |
| GET | `/booking-statuses` | ordered repair statuses |
| GET | `/testimonials` | approved reviews flagged for display (`is_demo` marks samples) |
| GET | `/products` | see the filters below; returns `{items, total, page, pages}` |
| GET | `/products/facets?category=` | brands, types, conditions, locations, price/capacity range |
| GET | `/products/:slug` | `{product, related, reviews}` (hidden products 404) |
| POST | `/products/:id/reviews` | customer only, and only for a product in one of their *Delivered* orders. `{rating 1–5, title?, comment}` goes to moderation |
| POST | `/bookings` | multipart, or JSON without a photo. Fields: `name, phone (10-digit Indian mobile), email?, appliance_type, brand?, model?, problem (≥10 chars), address, pincode (must be serviceable), preferred_date? (not in the past), preferred_time?, photo?` (jpeg/png/webp ≤ 8 MB). Returns `201 {ref:"CLS-R-…", …}` and notifies staff |
| GET | `/bookings/track?ref=&phone=` | both must match. Returns the status, the history and any shared estimate |
| POST | `/contact` | `{name, phone?, email?, subject, message (≥10 chars)}` (phone or email required) creates a support request `CLS-S-…` |

**`/products` filters:**

| Parameter | Values |
|---|---|
| `category` | category slug |
| `type` | appliance type |
| `brand`, `condition`, `subtype`, `location` | comma-separated lists |
| `min_price`, `max_price` | rupees |
| `min_capacity`, `max_capacity` | capacity value |
| `availability` | `available` (default), `all`, `sold` or `reserved` |
| `featured` | `1` |
| `search` | free text |
| `sort` | `newest`, `price_asc`, `price_desc` or `capacity` |
| `page`, `limit` | ≤ 60 |

Unverified reference (new) prices and energy ratings are never returned publicly.

## Auth: `/api/auth`

| Method | Path | Notes |
|---|---|---|
| POST | `/register` | `{name, email, phone, password}`. The password needs 8+ characters with a letter and a digit. Links earlier guest bookings with the same phone |
| POST | `/login` | `{identifier (email or mobile), password}`. Gives the same error for an unknown user and a wrong password |
| POST | `/logout` | |
| GET | `/me` | `{user}` or `{user:null}`; includes `permissions` |
| POST | `/change-password` | `{current, next}` |

## Customer account: `/api/account` (signed in)

| Method | Path | Notes |
|---|---|---|
| GET/PUT | `/profile` | name, email, phone |
| GET/POST | `/addresses` | `{label, name, phone, line1, line2?, area?, landmark?, city, state, pincode, lat?, lng?, is_default?}`. Each address is returned with a `serviceable` flag |
| PUT/DELETE | `/addresses/:id` | |
| GET | `/cart` | `{items, subtotal, discount, delivery, total, count, coupon, problems[]}` |
| POST | `/cart/items` | `{product_id, qty}`. Returns 409 if the product is unavailable or the qty exceeds stock |
| PATCH/DELETE | `/cart/items/:productId` | |
| POST | `/cart/coupon` | `{code}`; send an empty code to remove |
| GET | `/wishlist` | |
| POST/DELETE | `/wishlist/:productId` | |
| GET | `/orders` | |
| GET | `/orders/:ref` | items, status history, payments |
| POST | `/orders/:ref/cancel` | only while *Placed* or *Confirmed*; restores stock; a paid order becomes `refund_pending` |
| GET | `/orders/:ref/invoice` | printable HTML invoice |
| GET | `/bookings` | the customer's repair bookings |
| GET | `/payments` | |
| GET/POST | `/support` | `{subject, message}` |
| GET | `/notifications` | |
| POST | `/notifications/read` | |

## Checkout: `/api/checkout` (signed in)

| Method | Path | Notes |
|---|---|---|
| POST | `/` | `{address_id, payment_method: "cod"\|"razorpay", notes?}`. Re-validates stock, serviceability and the coupon, then decrements stock atomically and clears the cart. COD → `201 {order}` with `payment_status: pending`. Razorpay → `201 {order, razorpay:{order_id, amount, currency, key_id}}`; if Razorpay creation fails the order is cancelled and stock restored. Returns 422 when Razorpay is not configured |
| POST | `/:ref/retry-payment` | creates a new Razorpay order for an unpaid order |
| POST | `/verify` | `{razorpay_order_id, razorpay_payment_id, razorpay_signature}`. HMAC-SHA256 verified; only then is the order marked paid |
| POST | `/failed` | `{razorpay_order_id, reason?}` records the failure; the order stays retryable |
| POST | `/api/payments/webhook` | Razorpay webhook (raw body, `X-Razorpay-Signature` checked against `RAZORPAY_WEBHOOK_SECRET`). Handles `payment.captured`, `order.paid`, `payment.failed` and `refund.processed`, and is idempotent |

## Technician: `/api/technician` (role technician; only jobs assigned to them)

| Method | Path | Notes |
|---|---|---|
| GET | `/jobs?scope=history` | active jobs by default; `scope=history` lists finished ones |
| GET | `/statuses` | statuses a technician may set |
| GET | `/jobs/:id` | customer contact, address, maps link, history, shared notes, photos and estimates. Internal admin notes and financial totals are excluded |
| POST | `/jobs/:id/status` | `{status, note?}`; only statuses with `technician_can_set` |
| POST | `/jobs/:id/notes` | `{kind: inspection\|work, note}` |
| POST | `/jobs/:id/photos` | multipart `photos[]` |
| POST | `/jobs/:id/estimate` | `{items:[{description, amount}], labour, notes?}` shares the estimate and sets the status to `estimate_shared` |
| POST | `/jobs/:id/complete` | `{work_summary, final_amount, payment_collected, payment_mode: cash\|upi-manual\|not-collected}` |

## Admin: `/api/admin` (role admin or staff; each route checks a permission)

| Area (permission) | Endpoints |
|---|---|
| Dashboard (`dashboard`) | `GET /dashboard`: live counts. Revenue only with the `payments` permission, and excludes demo orders |
| Products (`products`) | `GET /products?status&category_id&search`, `GET/PUT/PATCH/DELETE /products/:id`, `POST /products`. `PATCH` accepts quick fields: `price, stock, status, featured`. Images: `POST /products/:id/images` (multipart `images[]`, re-encoded to WebP), `POST /products/:id/images/link` `{url, thumb_url?, alt?}` (a `/assets/…` or `/uploads/…` image), `PATCH /products/:id/images/:imageId` `{alt?, sort?}` (sort 0 = primary), `DELETE …` |
| Categories, Coupons, Service areas | `GET/POST /categories`, `PUT/DELETE /categories/:id`; the same pattern for `/coupons` and `/service-areas` |
| Orders (`orders`) | `GET /orders?status`, `GET /orders/:id`, `GET /orders/:id/invoice`, `POST /orders/:id/status` `{status, note?, cod_collected?}`. `Delivered` marks the products sold; `Cancelled` restores stock |
| Payments (`payments`) | `GET /payments`, `POST /payments/:id/refund` `{amount?}` (full refund when omitted; Razorpay refund API for online payments, a manual refund record for cash/UPI) |
| Bookings (`bookings`) | `GET /bookings?status&type&search`, `GET /bookings/:id`, `POST /bookings/:id/assign` `{technician_id}`, `POST /bookings/:id/status` `{status, note?, final_amount?, payment_status?: unpaid\|paid\|waived, payment_mode?}`, `POST /bookings/:id/notes` `{note, kind: internal\|inspection\|work}` (internal notes are hidden from technicians and customers), `POST /estimates/:id/status` `{status: shared\|approved\|rejected}` |
| Technicians (`technicians`) | `GET/POST /technicians`, `PUT /technicians/:id` |
| Customers (`customers`) | `GET /customers`, `GET /customers/:id`, `PATCH /customers/:id` `{is_active}` |
| Users and roles (`users`) | `GET/POST /users`, `PUT /users/:id`, `GET /roles`, `PUT /roles/staff` `{permissions[]}` |
| Reviews (`reviews`) | `GET /reviews`, `PATCH /reviews/:id` `{status: pending\|approved\|rejected}`, `DELETE /reviews/:id`, `POST /testimonials` (manual entry of a genuine testimonial) |
| Support (`support`) | `GET /support`, `PATCH /support/:id` `{status: open\|answered\|closed, reply?}` |
| Notifications | `GET /notifications`, `POST /notifications/read` |
| Media (`content`) | `GET /media` (uploads + site photo library), `POST /media` (multipart) |
| Content and SEO (`content`) | `/banners`, `/seo` CRUD |
| Settings (`settings`) | `GET /settings`, `PUT /settings/:key` (per-key schema; scalar keys take `{value}`), `/repair-charges` and `/booking-statuses` CRUD |
| Reports (`reports`) | `GET /reports?months=6` (max 24) returns monthly orders, revenue, bookings by status and appliance, and top products |
| Audit (`audit`) | `GET /audit` (latest entries) |
