# Known limitations

An honest list, so nothing here surprises you in production. Items are grouped by how much they matter.

## Must do before going live

- **Placeholder business data.** GSTIN, PAN, bank account, address, phone, logo, warranty and terms text, and the vehicle catalogue (names, prices, specs, photos) are invented. Vehicle images are drawn illustrations, not product photos. Replace them in Settings and Website catalogue.
- **Demo accounts.** Remove or change every `@bohre.demo` user (password `Demo@12345`), or skip the seed and use `npm run create-owner`.
- **Get the bill format checked by your CA.** The tax invoice follows CGST Rule 46 fields as I understand them (GSTIN, HSN, place of supply, taxable value, rate and amount per tax, amount in words, signature). HSN codes and GST rates in the seed (5% for EVs, 18% for accessories) are common but must be confirmed for your products.
- **Off-site backups.** The app makes nightly backups on the same server, or in the same Supabase project on the Vercel + Render + Supabase setup. Copying them elsewhere is your job (see DEPLOYMENT.md). Keep `ENCRYPTION_KEY` and `HMAC_KEY` safe; losing them means losing KYC data and uploaded files.
- **HTTPS.** Run behind a TLS reverse proxy. Login cookies are `Secure` in production.

## Not built (out of scope or needs a provider account)

- **E-invoicing (IRN/QR) and e-way bills.** Not integrated. E-invoicing is mandatory only above the turnover threshold (₹5 crore at the time of writing); check whether it applies to you.
- **GST returns.** No GSTR-1/3B export. The invoice data needed for it is all stored; an export can be added.
- **Automatic WhatsApp messages need Meta approval.** Without WhatsApp Cloud API credentials, WhatsApp works through one-tap share links that a person sends. With credentials, the code sends plain text; Meta requires approved templates for messages outside a 24-hour window, which is not implemented.
- **SMS** is not integrated.
- **Payment gateway / UPI collect** is not integrated. Payments are recorded manually; the UPI ID is printed on bills.
- **Bank finance (HDFC, Bajaj etc.)** is recorded as a payment mode with financer name and loan amount; there is no lender integration or disbursement tracking beyond that.
- **Supplier payments are not posted to the ledger as expenses.** They are recorded with their date and mode and reduce the cash or bank balance on Owner's money, but P&L counts vehicle cost at the time of sale (cost of goods sold), not when you pay the supplier. Input GST appears only in the GST estimate; credit is not carried between months.
- **Owner's money balances depend on complete entries.** Cash and bank are derived, not imported from the bank. Supplier bills paid before this feature are dated on their bill date and assumed paid by bank transfer. There is no bank-statement reconciliation, and one bank account is assumed (all non-cash modes land in "Bank").
- **Cancelled bills keep their receipts.** If a bill with a recorded receipt is cancelled and the money refunded, record the refund as an expense so the cash book stays right.
- **Multi-branch** is not supported (one agency profile, one stock pool).
- **Key rotation**: there is no script to re-encrypt KYC with a new `ENCRYPTION_KEY`.
- **Two-factor login** is not implemented.

## Works, with caveats

- **On-device OCR reads English text only** (Tesseract `eng`). Hindi names on Aadhaar are not read; the English line usually is. Accuracy depends on the photo; blurred, angled or glare-heavy photos fail. Staff must review every field, which the screen enforces by showing them editable before saving. Tested on clean specimen images, not on a wide set of real cards.
- **AI document reading** is optional and was **not exercised end to end** during development because no API key was available. The code is type-checked, and the route's sign-in, same-origin and "not configured" responses were tested; the image check, the API call and the parsing of its answer were not. Treat it as unverified until you try it with a key. It sends the image to Anthropic (see SECURITY.md). It enables Anthropic's server-side refusal fallback by default.
- **Offline mode** covers adding income/expense entries only. Bills, EMI payments and customer records need a connection, by design (numbering and stock must be checked on the server).
- **Rate limits** for the enquiry form, exports and AI scans are in memory, per process. Login throttling is in the database. On Vercel each function instance has its own memory, so the enquiry-form limit there is loose (exports and AI scans run on the single Render instance, where it holds).
- **Late fees** are accrued when the daily job or a payment touches a plan. If the worker is not running, overdue amounts on screen may lag until a payment or the cron endpoint runs.
- **Hindi website text** was written by me, not by a native copywriter. Have someone review it.
- **Email** needs your SMTP server. Delivery and spam placement are up to that provider.
- **Docker image build was not run in the development sandbox** because its network blocked Debian's package mirror. The Dockerfile was checked by running the standalone output the same way the image does (pages, API, OCR files and service worker served correctly), and CI builds both images on every pull request. Watch the first CI run.
- **Vercel + Render split** was tested locally with two production builds and an S3-compatible stand-in for Supabase Storage, not on the real hosts. Taken from the hosts' documentation and not yet observed: Vercel forwarding cookies and `x-forwarded-host` to Render, and how long Vercel's proxy waits while a sleeping free Render instance starts (if it gives up first, the browser shows an error and a retry a minute later works). The first deploy will show these.
- **Upload size on Vercel** is capped at 4 MB (`MAX_UPLOAD_MB=4`) because Vercel functions reject request bodies over 4.5 MB. Phone photos of documents are usually 1–4 MB; larger ones are refused with a clear message.
- **Backups in the bucket are not encrypted separately.** The bucket is private and Supabase encrypts storage at rest; KYC numbers and documents inside a dump are already encrypted by the app, but names, phone numbers and addresses are plain. Anyone with the bucket's access key can read the dumps, so treat that key like the database password.
- **Load**: built and tested for one showroom (hundreds of sales a year). Reports run SQL aggregates on the fly; that is fine at this scale but was not load-tested.

## What was verified, and how

- Unit tests: money, GST (inclusive/exclusive, intra/inter-state, odd-paisa split), invoice totals, EMI flat and reducing schedules, late fees, allocation order, foreclosure, ID validators, CSV and Excel helpers.
- Integration tests against PostgreSQL: issue/amend/cancel with ledger effects, gapless numbering under concurrent issues, EMI partial/late/advance payments, foreclosure, defaulters, bulk import.
- Playwright end-to-end: login and permissions, public site in both languages and the enquiry form, issuing a GST bill and downloading its PDF, issuing a bill on in-house EMI, recording an EMI payment, scanning a specimen ID card on the device, exports and import validation.
- Manually in a browser: every admin page loads without console errors; offline entry and sync on a production build; backup → restore into a scratch database matched row counts and money totals exactly.
