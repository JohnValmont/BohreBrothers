# Bohre Brothers Electric Vehicles

A public bilingual website (English and Hindi) and an agency console for an EV and e-scooter dealership: GST billing, in-house EMI, inventory by chassis/motor/battery number, customers with encrypted KYC, income and expenses with P&L, leads, service, suppliers, paperwork, staff, backups and more.

Built with Next.js 16 (App Router), TypeScript, Tailwind CSS 4, PostgreSQL with Prisma migrations, decimal.js for money, react-pdf for server-side PDFs, and Playwright plus Vitest for tests.

| | |
|---|---|
| Sample GST invoice | [samples/sample-invoice.pdf](samples/sample-invoice.pdf) |
| Sample EMI receipt | [samples/sample-receipt.pdf](samples/sample-receipt.pdf) |
| Sample P&L statement | [samples/sample-profit-and-loss.pdf](samples/sample-profit-and-loss.pdf) |
| User guide (for the shop) | [docs/USER_GUIDE.md](docs/USER_GUIDE.md) |
| Architecture and data model | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| Deployment, backups, scheduler | [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) |
| Security | [docs/SECURITY.md](docs/SECURITY.md) |
| Known limitations | [docs/LIMITATIONS.md](docs/LIMITATIONS.md) |

## Run it locally

Needs Node 22 and PostgreSQL 16 or newer.

```bash
cp .env.example .env
# fill DATABASE_URL, and generate keys:
#   ENCRYPTION_KEY=$(openssl rand -hex 32)  HMAC_KEY=$(openssl rand -hex 32)  CRON_SECRET=$(openssl rand -hex 24)
npm ci                      # also copies the on-device OCR files into public/ocr
npx prisma migrate deploy
npm run db:seed             # demo data: 110 customers, ~120 invoices, 43 EMI plans, a year of income and expenses
npm run dev                 # http://localhost:3000  (website at /en and /hi, console at /admin)
npm run worker              # optional: daily reminders and nightly backups
```

Or with Docker: `cp .env.example .env`, fill it in, then `docker compose up -d --build` (details in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)).

Production runs on **Vercel** (pages) + **Render** (API, reminders, backups) + **Supabase** (PostgreSQL and file storage), configured by `vercel.json` and `render.yaml`. The step-by-step setup is in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md#option-a-vercel-pages--render-api-and-jobs--supabase-database-and-files).

### Demo logins

All demo accounts use the password `Demo@12345`. Change or deactivate them before going live.

| Email | Role | Can do |
|---|---|---|
| owner@bohre.demo | Owner | Everything, including settings, backups and deleting money entries |
| manager@bohre.demo | Manager | Everything except settings, backups and deleting money entries |
| accounts@bohre.demo | Accountant | Billing, payments, EMI, income and expenses, suppliers, exports, audit log |
| staff@bohre.demo | Staff | Customers, bills (create, not issue), payments, leads, service, quotations |

The full permission matrix is in [src/lib/rbac.ts](src/lib/rbac.ts).

## Tests

```bash
npm test                    # unit: money, GST, EMI (flat and reducing), invoice totals, ID validators, CSV/Excel helpers
DATABASE_URL=postgresql://…/bohre_test npm run test:integration   # billing and EMI flows, gapless numbering under concurrency, import
npm run build && npm run test:e2e                                 # Playwright against a seeded database
npm run lint && npm run typecheck
```

CI runs all of the above plus a Docker build on every pull request ([.github/workflows/ci.yml](.github/workflows/ci.yml)).

## Placeholders to replace before going live

The business details in the seed are placeholders: GSTIN `23AAKFB4821C1Z0`, PAN, bank account, address, phone numbers, logo, warranty text and the vehicle catalogue. Change them in **Settings & bill templates** and **Website catalogue**. See [docs/LIMITATIONS.md](docs/LIMITATIONS.md) for what else needs attention.
