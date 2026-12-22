# What is needed before launch

Nothing below is faked in the code. Each feature switches on when its value is provided. The admin dashboard (Dashboard → Integrations) shows what is configured.

## Accounts and API keys (`server/.env`)

| Integration | Variables | Where to get it | Without it |
|---|---|---|---|
| **Razorpay** (online payments) | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | dashboard.razorpay.com → Settings → API Keys / Webhooks (needs business KYC) | Checkout offers **Cash on Delivery only**. Nothing is ever marked paid without a verified Razorpay signature or an admin recording cash collected |
| **Email** (booking/order emails to staff and customers) | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`, `ADMIN_NOTIFY_EMAIL` | Google Workspace / Zoho Mail / Amazon SES / Brevo | Notifications are still stored and shown in the admin and customer dashboards; no email is sent |
| **SMS / OTP** | `SMS_PROVIDER`, `SMS_API_KEY` | MSG91, 2Factor, Twilio. Indian SMS also needs **DLT registration** of the sender ID and templates | Not connected. Login is email or mobile + password. The provider call has to be added once a provider is chosen, because each provider's API and DLT templates differ |
| **WhatsApp Business API** (automatic messages) | `WHATSAPP_API_TOKEN` (+ phone number ID) | Meta Business / a BSP such as Interakt, Gupshup or WATI | Not connected. The site's WhatsApp buttons work now via `wa.me` links to the number set in Admin → Content |
| **Google Maps** (embedded maps, address autocomplete) | `GOOGLE_MAPS_API_KEY` | console.cloud.google.com (billing account required) | Technicians get a normal Google Maps directions link, and customers can attach their GPS location to an address |

## Business information (Admin → Content)

These are placeholders now and are flagged as such:
- Phone and WhatsApp number (placeholder `+91 90000 00000`)
- Email (placeholder `hello@example.com`)
- Full street address and Google Maps link
- Business hours
- GSTIN (printed on invoices when set)
- Social media links

After entering them, tick **Business details verified**. Only then does the site publish LocalBusiness structured data to Google.

## Content only you can provide
- Real inventory: photos of each actual unit, model, age, condition, inspection notes, warranty and price.
- Real repair charges, or leave "Quoted after inspection".
- The confirmed list of serviceable PIN codes.
- Delivery charges and the free-delivery threshold (Admin → Settings).
- Genuine customer testimonials, used with the customer's permission.
- Photos of your own technicians and workshop, to replace the licensed stock photos.
- A legal review of the Privacy Policy and Terms templates.

## Local development logins (in `server/.env`, not for production)
- Admin: `ADMIN_EMAIL` / `ADMIN_PASSWORD`
- Technician: `DEV_TECHNICIAN_EMAIL` / `DEV_TECHNICIAN_PASSWORD`. This account is never created when `NODE_ENV=production`.
