# Deployment

The production setup is **Vercel + Render + Supabase**. Docker Compose on one server (Option B) and a plain Node
install (Option C) also work and need no cloud accounts.

## Option A: Vercel (pages) + Render (API and jobs) + Supabase (database and files)

```
 browser ──► Vercel (sin1)  pages, sign-in, forms (server actions)
               │  /api/* is proxied (same origin, cookies intact)
               ▼
            Render (Singapore)  bohre-api: every /api route, PDF/Excel exports, AI reading, backups (pg_dump)
               │
               │  Vercel Cron: /cron/reminders 08:30 IST (runs on Vercel), /cron/backup 02:15 IST (handed to Render)
               ▼
            Supabase (ap-southeast-1)  PostgreSQL + private Storage bucket `bohre-files` (uploads/ and backups/)
```

Keep all three in Singapore: every page makes several database round trips, so distance between the app and the
database matters more than distance to the visitor.

What each host gets:

| Host | Runs | Plan |
|---|---|---|
| Vercel | The Next.js app. `API_ORIGIN` makes it forward `/api/*` to Render (see `next.config.ts`). | Hobby works; Pro for a business |
| Render `bohre-api` | The same app from the `Dockerfile`, with `SERVE_API_ONLY=1`: pages redirect to Vercel, `/api` is served. Applies migrations when it starts (`MIGRATE_ON_START=1`). | Free. It sleeps after 15 idle minutes, so the first export or document view after a quiet spell waits about a minute. Starter (~$7/month) removes that |
| Vercel Cron | Daily reminders (run on Vercel) and the nightly backup (Vercel asks Render, retrying while it wakes) | Included in Hobby (once a day per job, within the hour) |
| Supabase | PostgreSQL 17 and Storage | Free to start; free projects pause after a week without activity (the daily jobs count as activity) |

### 1. Supabase

The project already exists and the private bucket `bohre-files` has been created. In the Supabase dashboard:

1. **Database password**: Project Settings → Database. Reset it if you do not have it; it goes only into Render and
   Vercel, never into the repository.
2. **Connection strings**: click **Connect** at the top of the project page. Copy two of them and put your password in:
   - **Transaction pooler** (port **6543**): becomes `DATABASE_URL`. Add `?pgbouncer=true&connection_limit=5&sslmode=require`
     for Render and `?pgbouncer=true&connection_limit=1&sslmode=require` for Vercel.
   - **Session pooler** (port **5432**): becomes `DIRECT_URL`, with `?sslmode=require`. Used for migrations and
     `pg_dump`, which cannot go through the transaction pooler. (The "Direct connection" is IPv6-only, and Render
     cannot reach IPv6, so use the session pooler.)
3. **Storage keys**: Storage → S3 Configuration (Project Settings → Storage on some dashboards). Note the
   **endpoint** (`https://<ref>.storage.supabase.co/storage/v1/s3`) and **region**, then **New access key**. Copy the
   access key ID and secret: the secret is shown once.
4. **Recommended: turn off the Data API** (Project Settings → Data API, or API → "Enable Data API"). The app never
   uses it. The migration `lock_down_hosted_api_roles` already removes the public roles' access to every table and
   turns on row-level security, so this is a second lock, not the only one.

### 2. Render

1. Render dashboard → **New → Blueprint** → choose this repository. It reads `render.yaml` and proposes one free
   web service, `bohre-api`.
2. Fill the values it asks for:

   | Key | Value |
   |---|---|
   | `APP_URL` | The Vercel address, e.g. `https://bohre-brothers.vercel.app` (or your own domain). If you do not know it yet, put a placeholder and correct it after step 3. |
   | `DATABASE_URL` | Transaction pooler string with `?pgbouncer=true&connection_limit=5&sslmode=require` |
   | `DIRECT_URL` | Session pooler string with `?sslmode=require` |
   | `S3_ENDPOINT`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | From Supabase step 3 |

   | `ENCRYPTION_KEY`, `HMAC_KEY` | `openssl rand -base64 32`, one each |
   | `CRON_SECRET` | `openssl rand -hex 24` |

   Use the same three values on Vercel. **Keep them in your password manager**: losing `ENCRYPTION_KEY` makes stored
   KYC numbers and documents unreadable, for good.
3. Optional, on `bohre-api` → Environment: `SMTP_*` and `NOTIFY_EMAIL` (reminder emails), `WHATSAPP_TOKEN` and
   `WHATSAPP_PHONE_ID`, `ANTHROPIC_API_KEY` ("Read with AI" on the Scan page, and reading handwritten bills). It is needed on Render only:
   the AI call runs there, and the Vercel pages show the AI buttons whenever `API_ORIGIN` is set.
4. Apply. The first deploy builds the image (~5–10 minutes), then the container runs `scripts/migrate.sh` (creates
   the tables) and starts. Check `https://bohre-api.onrender.com/api/health` (your service's address) returns `{"ok":true}`.
5. **Owner account**: on a paid instance, `bohre-api` → **Shell**, then
   `OWNER_PASSWORD='a-long-password-1' node scripts/create-owner.mjs you@example.com "Your Name"`.
   The free plan has no Shell: run the same command from any computer with this repository and Node 22, with
   `DATABASE_URL` set to the session pooler string.

### 3. Vercel

1. **Add New → Project** → import this repository. Framework preset: Next.js (from `vercel.json`, region `sin1`).
2. Environment variables (Production):

   | Key | Value |
   |---|---|
   | `API_ORIGIN` | The Render service address, e.g. `https://bohre-api.onrender.com` (no trailing slash) |
   | `APP_URL` | This Vercel address or your domain |
   | `DATABASE_URL` | Transaction pooler string with `?pgbouncer=true&connection_limit=1&sslmode=require` |
   | `ENCRYPTION_KEY`, `HMAC_KEY`, `CRON_SECRET` | **Exactly** the values Render generated |
   | `S3_BUCKET` | `bohre-files` |
   | `S3_ENDPOINT`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | Same as Render |
   | `S3_FORCE_PATH_STYLE` | `true` |
   | `MAX_UPLOAD_MB` | `4` (Vercel functions accept request bodies up to 4.5 MB) |

   Optional: `SMTP_*` (invoice emails are sent from forms, which run on Vercel).
3. Deploy. If `APP_URL` on Render was a placeholder, set it to the real address now and redeploy `bohre-api`.
4. Sign in at `https://<your-vercel-address>/login` with the owner account, then fill **Settings & bill templates**.

`API_ORIGIN` is read when Vercel builds, so changing it needs a redeploy. Preview deployments use the same
variables unless you scope them to Production; scope the database and keys to Production only if you do not want
previews touching live data.

### How a request flows, and what was checked

- Pages, sign-in and forms run on Vercel. Uploaded files are encrypted on Vercel (AES-256-GCM) before they go to the
  bucket.
- Every `/api` call goes to Render through Vercel's proxy. The browser sees one origin, so the session cookie
  travels and the CSRF check passes: it accepts the `x-forwarded-host` the proxy adds, which a cross-site page
  cannot forge.
- **Back up now** on Vercel asks Render (`POST /api/cron/backup` with `CRON_SECRET`) because Vercel has no `pg_dump`.
- Vercel Cron calls `/cron/reminders` and `/cron/backup` (outside `/api`, so they are not proxied) with
  `Authorization: Bearer $CRON_SECRET`, which Vercel adds when `CRON_SECRET` is set.

Verified locally before release with two production builds (one with `API_ORIGIN`, one with `SERVE_API_ONLY=1`)
and an S3-compatible server standing in for Supabase Storage: sign-in, Excel export, document upload and viewing,
backup and download all went through the proxy; a cross-origin POST was refused (403); stopping the API server made
`/api` fail while pages kept working. Not verifiable without the real accounts: Vercel's proxy headers (taken from
Vercel's documentation) and how the proxy behaves while the free Render instance wakes up.

### Upgrades

Push to `main`. Render rebuilds, migrates as it starts, then switches over; Vercel rebuilds pages. Vercel usually finishes first,
so for a few minutes new pages can meet the old API. Migrations here only add things, which keeps that window
harmless; if one ever drops or renames a column, deploy Render first and Vercel after.

### Backups on this setup

- Every night around 02:15 IST Vercel Cron makes Render run `pg_dump` (app schema only) and upload
  `db-YYYYMMDD-HHMMSS.dump` to `bohre-files/backups/`. Dumps older than `BACKUP_KEEP_DAYS` (14) are pruned. Uploaded
  files are already in the same bucket and are not tarred again.
- Owner → Backup & import lists those dumps, and can download them or take one now.
- The dumps live in the same Supabase project as the database, so they do not survive the project being deleted.
  Download one every week or so and keep it somewhere else, together with your keys stored separately.
- To restore: `DIRECT_URL=<session pooler> DATABASE_URL=<same> scripts/restore.sh db-….dump` from any machine
  with PostgreSQL 17 client tools. Try it on a scratch Supabase project first.

## Option B: Docker Compose on a small VPS

A 2 vCPU / 4 GB VPS in an Indian region is enough for one showroom.

```bash
git clone <repo> && cd BohreBrothers
cp .env.example .env
# Fill in: POSTGRES_PASSWORD, APP_URL, and generate keys
openssl rand -hex 32   # → ENCRYPTION_KEY
openssl rand -hex 32   # → HMAC_KEY
openssl rand -hex 24   # → CRON_SECRET
docker compose up -d --build
docker compose run --rm worker npm run db:seed     # only for a demo; skip for a real shop
```

Services:

| Service | Image target | Job |
|---|---|---|
| `db` | postgres:17-alpine | Database, data in the `pgdata` volume |
| `migrate` | worker | Runs `prisma migrate deploy` once, then exits |
| `web` | web | Next.js standalone server on port 3000, starts after migrations succeed |
| `worker` | worker | Daily reminders and nightly backups (IST) |

Uploaded files live in the `storage` volume, backups in `backups`. Both web and worker mount them.

Put HTTPS in front. With Caddy, a two-line `Caddyfile` is enough:

```
agency.example.com {
  reverse_proxy localhost:3000
}
```

Session cookies are `Secure` in production, so the console only works over HTTPS (or on `localhost`). For a quick internal trial over plain HTTP you can set `INSECURE_COOKIES=1`; do not leave it on.

### First login on a real install

The seed creates demo users. For a real shop, skip the seed and create your owner account:

```bash
docker compose run --rm -e OWNER_PASSWORD='a-long-password-1' worker npm run create-owner -- you@example.com "Your Name"
```

(Without Docker: `OWNER_PASSWORD=... npm run create-owner -- you@example.com "Your Name"`.) If you did run the seed, change or deactivate every `@bohre.demo` account in **Staff & attendance**.

Then fill **Settings & bill templates**: legal name, GSTIN (its first two digits must match the state code), PAN, address, bank and UPI, invoice prefix, terms, logo.

### Upgrades

```bash
git pull && docker compose up -d --build
```

Migrations run automatically before the new web container starts.

## Option C: Without Docker

```bash
npm ci && npm run build
npx prisma migrate deploy
npm run start            # web, port 3000
npm run worker           # in a second process (systemd or pm2)
```

`npm run build` produces `.next/standalone`; the Dockerfile shows exactly which folders to copy if you deploy that instead.

## Backups

What is backed up: a PostgreSQL custom-format dump (`db-YYYYMMDD-HHMMSS.dump`) and a tarball of uploaded files (`files-….tar.gz`). The script checks that the dump lists the invoice table before declaring success, and deletes local backups older than `BACKUP_KEEP_DAYS` (default 14).

- **Automatic**: the worker runs it every night at 02:15 IST when `BACKUP_DIR` is set.
- **Manual**: Owner → Backup & import → Back up now, or `npm run backup`.
- **Off-site (you must set this up)**: a backup on the same disk does not survive a disk failure. Copy `BACKUP_DIR` elsewhere daily, for example `rclone copy /var/lib/docker/volumes/bohrebrothers_backups/_data remote:bohre-backups` from host cron, or your VPS provider's volume snapshots.
- **Keys**: store `ENCRYPTION_KEY` and `HMAC_KEY` in a password manager, separately from the backups. Without them, KYC numbers and uploaded documents in a backup cannot be read. With them, anyone holding a backup can read everything, so protect both.

### Restore

```bash
docker compose stop web worker
docker compose run --rm -e CONFIRM=yes worker bash scripts/restore.sh /backups/db-20261211-021500.dump /backups/files-20261211-021500.tar.gz
docker compose start web worker
```

`restore.sh` asks for confirmation unless `CONFIRM=yes`, restores in a single transaction, and then unpacks files. Practise a restore into a scratch database once before you need it; the backup/restore cycle was verified row-for-row during development, but your environment is what matters.

Postgres versions: `pg_dump` must be the same major version as the server or newer. The Docker images use Postgres 17 tools against a Postgres 17 server.

## Scheduler options

The worker covers reminders and backups. If your host gives you cron but no long-running worker (Render, most PaaS), call the endpoints instead. `node scripts/trigger.mjs reminders|backup` does this with `API_URL` and `CRON_SECRET` set, or with curl:

```
30 8 * * *  curl -fsS -X POST -H "Authorization: Bearer $CRON_SECRET" https://agency.example.com/api/cron/reminders
15 2 * * *  curl -fsS -X POST -H "Authorization: Bearer $CRON_SECRET" https://agency.example.com/api/cron/backup
```

The backup endpoint needs `pg_dump` on the server answering it (the Docker image has it; Vercel does not).

Running both is safe: reminders are de-duplicated.

## Optional integrations

| Feature | Variables | Without it |
|---|---|---|
| Email invoices and reminder digests | `SMTP_*`, `NOTIFY_EMAIL` | "Email" button explains email is not set up |
| WhatsApp Cloud API reminders | `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID` | Staff use one-tap `wa.me` share links (opens WhatsApp with the message filled in) |
| AI document reading | `ANTHROPIC_API_KEY`, `OCR_VISION_MODEL` | On-device OCR only (English text) |

WhatsApp Cloud API needs a Meta Business account and approved message templates for messages sent outside a 24-hour customer window. The code sends plain text messages; check Meta's current template rules before relying on automated customer reminders.

## Monitoring

- `GET /api/health` returns `{"ok":true}` when the app can reach the database, 503 otherwise (used by the Docker and Render health checks).
- Logs go to stdout; use `docker compose logs -f web worker`.
- Failed backups are written to the audit log and the worker log.
