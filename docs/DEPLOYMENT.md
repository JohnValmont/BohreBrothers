# Deployment

## Option A: Docker Compose on a small VPS (recommended)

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

## Option B: Without Docker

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

The worker covers reminders and backups. If your host gives you cron but no long-running worker (some PaaS), call the reminder endpoint instead:

```
30 8 * * *  curl -fsS -X POST -H "Authorization: Bearer $CRON_SECRET" https://agency.example.com/api/cron/reminders
```

Running both is safe: reminders are de-duplicated.

## Optional integrations

| Feature | Variables | Without it |
|---|---|---|
| Email invoices and reminder digests | `SMTP_*`, `NOTIFY_EMAIL` | "Email" button explains email is not set up |
| WhatsApp Cloud API reminders | `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID` | Staff use one-tap `wa.me` share links (opens WhatsApp with the message filled in) |
| AI document reading | `ANTHROPIC_API_KEY`, `OCR_VISION_MODEL` | On-device OCR only (English text) |

WhatsApp Cloud API needs a Meta Business account and approved message templates for messages sent outside a 24-hour customer window. The code sends plain text messages; check Meta's current template rules before relying on automated customer reminders.

## Monitoring

- `GET /en` returns 200 when the app and database are up (used by the Docker health check).
- Logs go to stdout; use `docker compose logs -f web worker`.
- Failed backups are written to the audit log and the worker log.
