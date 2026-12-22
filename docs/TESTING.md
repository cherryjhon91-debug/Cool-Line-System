# Testing report (22 Dec 2026)

## 1. Automated API tests: `cd server && npm test`
Each run starts its own API server on port 4100 with a **throwaway database and upload folder**, so real data is never touched. Every request goes over real HTTP.

**Result: 14 / 14 passed.**

| Test | What it proves |
|---|---|
| health and database | API up, SQLite connected |
| CSRF header required | POST without `X-Requested-With: CoolLine` is rejected (403) |
| catalogue, filters, facets | category and price filters return only matching items; unverified reference prices never leak |
| booking validation | bad phone or appliance → 400 with field errors; an unserviced PIN (110001) → 422 |
| guest booking + photo + tracking | multipart booking stored with ref `CLS-R-…`; photo re-encoded; tracking works only with the matching phone |
| upload rejects non-images | a script disguised as `.png` is refused |
| registration and login | weak password refused; guest booking auto-linked to the new account; wrong password → 401 |
| access control | customers get 403 on admin and technician APIs; guests get 401 on the cart |
| cart, wishlist, coupon, COD checkout | address saved, stock limit enforced (409), invalid coupon refused, online payment refused while Razorpay is unconfigured, COD order created **unpaid**, cart cleared, product reserved |
| admin dashboard | real counts from the database |
| admin product CRUD + images | create, upload (served as WebP), quick price/status edit, delete → public 404 |
| technician flow | assign → technician sees only their own job with no financial fields; restricted status refused; on the way → inspection note → estimate (total computed) → complete with cash; customer tracking shows the full history and paid |
| order lifecycle | Delivered + COD collected marks the order paid and the product sold; invoice renders |
| staff permissions | staff can see bookings but get 403 on payments and users; no revenue on their dashboard; audit log records the actions |

## 2. Real-browser checks (headless Chrome, production build)
Every page was loaded and scrolled to the bottom. Each was checked for console errors, failed network requests, broken images, images without alt text and horizontal overflow, and a screenshot was reviewed.

| Area | Size | Result |
|---|---|---|
| Home, the 3 repair pages, Pre-Owned plus 3 categories, product detail, Book a Repair, Track, About, Contact, Login, Register, Privacy, Terms, Image Credits, 404 | desktop 1440×900 | all pass |
| Home, AC and washer repair, Pre-Owned, product detail, Book a Repair, Track, Contact, Login, About | mobile 390×844 | all pass, no sideways scrolling |
| Staff login → all 20 admin modules | desktop | all pass |
| Technician login → My jobs | desktop | pass |

## 3. Bugs found and fixed during testing
- **Payments in production:** helmet's default Content-Security-Policy would have blocked Razorpay Checkout. Explicit CSP directives were added.
- **Invisible images:** images that finished loading before React attached its handler stayed transparent, including the hero photo. Fixed for every image on the site.
- **Dead-end error screen:** one failed start-up request stranded visitors on an error page. The site now retries with back-off and offers a "Try again" button.
- **Hero headline:** the words were missing their spaces. Fixed.
- **Demo listing photos:** they could show the wrong appliance type, or internal close-ups. They are now matched by type and brand, and exterior shots only.
- **Six licensed photos removed:** they showed other businesses' names, price tags or foreign store text.
- **React warning:** an unknown-prop warning (`fetchPriority`) was removed.

## 4. Not tested, because it needs credentials or real-world setup
- **Razorpay:** live or test payments, the webhook and refunds. The code is in place, but no keys were provided. Test it in Razorpay test mode before going live (see DEPLOYMENT.md §4).
- **Email delivery:** needs SMTP. **SMS/OTP and the WhatsApp Business API:** not connected (see CREDENTIALS.md).
- **Real devices:** iOS Safari and low-end Android were not available. Test on a real phone before launch.

## 5. Known notes
- **OneDrive:** while the project sits inside OneDrive, syncing touches files and makes `npm run dev` (watch mode) restart the API repeatedly. Use `node src/index.js` in `server/`, or move the project outside OneDrive.
- **`npm audit`:** run it in `client/` and `server/` before deploying, and review anything it reports.
