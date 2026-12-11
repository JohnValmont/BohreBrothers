# Architecture

## Shape of the system

```
Browser ──► Next.js 16 (App Router, one Node process)
              ├─ (site)/[lang]    public website, statically generated per language, revalidated
              ├─ (app)/admin/*    agency console: React Server Components + server actions
              ├─ api/*            route handlers: PDFs, exports, lookups, uploads, cron, offline sync
              └─ src/proxy.ts     session gate for /admin (Next 16 "proxy", formerly middleware)
                     │
                     ▼
              PostgreSQL (Prisma)          storage/ (encrypted uploads)
                     ▲
Worker (node-cron, IST) ── daily reminders, nightly pg_dump backup
```

There is one deployable web app and one worker. No queue, cache or search service is needed at this scale (a single showroom, thousands of records per year). Postgres does the work: indexes, a `Counter` row for invoice numbers, and SQL aggregates for reports.

## Code layout

| Path | What lives there |
|---|---|
| `src/lib/core/` | Pure, framework-free logic with unit tests: `money.ts` (decimal.js, Indian grouping, amount in words), `gst.ts` (inclusive/exclusive tax, CGST+SGST vs IGST, GSTIN check digit, state codes), `emi.ts` (flat and reducing schedules, late fees, allocation, foreclosure), `invoice.ts` (line and invoice totals), `ids.ts` (Aadhaar Verhoeff, PAN, mobile, registration numbers), `ocr-parse.ts`, `dates.ts` (IST) |
| `src/lib/validation.ts` | zod schemas shared by forms and server actions |
| `src/lib/rbac.ts` | Role → permission matrix used by both server guards and UI |
| `src/lib/server/` | Server-only code: `auth.ts` (argon2id, sessions, throttling), `crypto.ts` (AES-256-GCM, HMAC blind index), `storage.ts` (magic-byte checked, encrypted uploads), `audit.ts`, `notify.ts` (SMTP, WhatsApp Cloud API), `vision.ts` (optional Claude document reading), `export.ts`, `import.ts`, `backups.ts`, `pdf/*` |
| `src/lib/server/services/` | Business transactions: `billing.ts` (draft → issue → amend → cancel, ledger posting), `emi.ts` (plans, payments, late fees, foreclosure, collections), `ledger.ts`, `finance.ts`, `quotation.ts`, `reminders.ts` |
| `src/app/(app)/admin/<module>/` | One folder per module: `page.tsx` (server component), `actions.ts` (server actions), client components beside them |
| `prisma/` | Schema, SQL migrations, seed |
| `scripts/` | Worker, backup/restore, OCR asset copy |
| `tests/` | `unit/`, `integration/` (real Postgres), `e2e/` (Playwright) |

## Money

- Stored as `NUMERIC(14,2)`, handled in code as `decimal.js`. Floats never touch money; the only conversion to a JavaScript number is for chart drawing and for writing Excel cells (two-decimal rupee values are exact there).
- Prices are GST-inclusive by default (how two-wheeler showrooms quote). Tax is backed out per line and rounded to paise half-up; the invoice total is the sum of line totals, so the printed lines always add up.
- Insurance and registration are "collected on behalf" lines: printed on the bill, not part of taxable value, not counted as income.
- Intra-state sales split GST into CGST and SGST (each half; SGST takes the odd paisa); inter-state sales use IGST. The place of supply defaults to the customer's state.

## Billing lifecycle

1. **Draft**: free to edit or discard. No number is used.
2. **Issue**: in one database transaction, the next number is taken from `Counter` with a row lock (`BB/2026-27/00001`, reset each financial year), the vehicle is marked sold, a `Sale` row is created, income is posted to the ledger with the vehicle's cost recorded for profit, an EMI plan and schedule are created if chosen, and the first payment and receipt are recorded. The concurrency test issues invoices in parallel and checks there are no gaps or duplicates.
3. **Amend**: allowed with a reason; the previous version is snapshotted to `InvoiceVersion`, ledger postings are re-done. The number never changes.
4. **Cancel**: the number stays used (gapless means no reuse), the vehicle returns to stock, income is reversed.

## EMI

- Flat: interest = principal × rate × months / 12, spread evenly; reducing: standard amortisation. Both round each instalment to the rupee and put the rounding difference in the last instalment so the schedule sums exactly.
- A payment is allocated oldest instalment first, and within an instalment late fee → interest → principal. Late fees (fixed or percentage, with grace days) accrue when the reminder job or a payment touches the plan.
- Foreclosure quote = everything due now + future principal + a configurable charge; future interest is waived.

## Data model

```mermaid
erDiagram
  User ||--o{ Session : has
  User ||--o{ AuditLog : writes
  User ||--o{ Attendance : marks
  User ||--o{ Commission : earns
  User ||--o{ Sale : "sells (salesperson)"
  User ||--o{ Lead : "is assigned"
  User ||--o{ Notification : receives
  VehicleModel ||--o{ ModelVariant : has
  VehicleModel ||--o{ VehicleUnit : "stock of"
  VehicleModel ||--o{ Lead : "interested in"
  ModelVariant ||--o{ VehicleUnit : ""
  Supplier ||--o{ Purchase : bills
  Supplier ||--o{ VehicleUnit : supplies
  Purchase ||--o{ VehicleUnit : contains
  Customer ||--o{ Sale : buys
  Customer ||--o{ Invoice : "billed on"
  Customer ||--o{ Payment : pays
  Customer ||--o{ EmiPlan : owes
  Customer ||--o{ Document : "KYC files"
  Customer ||--o{ CustomerNote : ""
  Customer ||--o{ Quotation : ""
  Customer ||--o{ ServiceRecord : ""
  Customer ||--o{ Lead : "converted from"
  VehicleUnit ||--o| Sale : "sold in"
  VehicleUnit ||--o{ ServiceRecord : serviced
  Sale ||--o| Invoice : "billed by"
  Sale ||--o| EmiPlan : "financed by"
  Sale ||--o| Commission : ""
  InvoiceTemplate ||--o{ Invoice : renders
  Invoice ||--o{ InvoiceItem : lines
  Invoice ||--o{ InvoiceVersion : history
  Invoice ||--o{ Payment : receives
  EmiPlan ||--o{ EmiInstallment : schedule
  EmiPlan ||--o{ Payment : receives
  Payment ||--o{ PaymentAllocation : splits
  EmiInstallment ||--o{ PaymentAllocation : "paid by"
  Category ||--o{ Transaction : groups
  Transaction ||--o{ Document : attachments
  Lead ||--o{ LeadActivity : log
```

Standalone tables: `AgencyProfile` (one row: GSTIN, bank, bill settings), `Counter` (gapless sequences), `LoginAttempt` (throttling).

Key constraints: chassis, motor and battery numbers are unique; a unit can be sold once (`Sale.unitId` unique); Aadhaar and PAN have unique blind indexes; `Transaction.clientRef` is unique so offline and imported entries are idempotent.

## Background work

`scripts/worker.ts` runs two jobs in `Asia/Kolkata`:

- 08:30 daily: EMI due-soon, due-today and overdue reminders (steps at 1, 7, 15, 30, 60 days), lead follow-ups, service due, insurance renewals. Each reminder has a dedupe key, so re-running sends nothing twice. Notifications appear in the console; email and WhatsApp go out only if configured.
- 02:15 daily: `scripts/backup.sh`.

The same reminder job is exposed at `POST /api/cron/reminders` (bearer `CRON_SECRET`) for hosts that prefer an external scheduler.

## Offline

The console registers a service worker in production. Build assets are cached; public website pages fall back to their last cached copy; console pages and API responses are never cached. When the network drops, income and expense entries are queued in `localStorage` with a client-generated key and replayed when the browser is back online; `/offline.html` offers the same quick entry if the console is opened with no connection.
