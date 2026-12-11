# Security

This describes what the code does. It has not had an external penetration test; get one before storing real customer KYC at scale.

## Accounts and sessions

- Passwords are hashed with **argon2id** (19 MiB memory, 2 iterations, OWASP baseline). New passwords need 10+ characters with a letter and a digit.
- Sessions are random 256-bit tokens stored hashed in the database, sent as an `HttpOnly`, `SameSite=Lax`, `Secure` (production) cookie, valid 7 days with sliding renewal. Logging out deletes the session row; resetting a user's password or deactivating them revokes their sessions. Role and active status are read from the database on every request, so a role change applies immediately.
- Login throttling is stored in the database (survives restarts, works across instances): 5 failed attempts per account or 20 per IP in 15 minutes blocks further attempts.
- Every server action and API route checks the role permission itself (`assertPermission` / `can`). Hiding a button in the UI is never the only control. The matrix is in `src/lib/rbac.ts`.

## Customer KYC

- Aadhaar and PAN are encrypted with **AES-256-GCM** (random IV per value, key version prefix) using `ENCRYPTION_KEY`. Only the last four characters are stored in clear, for masked display.
- Exact-match search uses an **HMAC-SHA256 blind index** with a separate `HMAC_KEY`, so the database never holds a reversible or rainbow-table-friendly hash of an Aadhaar number.
- Revealing full numbers requires the `kyc.reveal` permission (Owner and Manager) and is written to the audit log.
- Uploaded KYC documents and attachments are encrypted on disk with the same scheme and served only through an authenticated route.
- Exports, the JSON snapshot and the audit log never contain full KYC numbers or ciphertext.
- Scanning: on-device OCR runs entirely in the browser. Scan results are passed to the customer form through `sessionStorage` (cleared on read), never through the URL.

### AI document reading (optional)

If `ANTHROPIC_API_KEY` is set, staff can press "Read with AI" on the scan page. The image is sent to Anthropic's API for extraction. Consider before enabling:

- An Aadhaar or PAN image leaves your server. Check Anthropic's current data-retention terms and whether they fit your obligations under India's Digital Personal Data Protection Act, 2023. Tell customers if you use it.
- The route is limited to users who can create bills, rate-limited to 30 scans per user per hour, capped at 5 MB, checks the file really is an image, and writes an audit entry (without the extracted values).
- The request enables Anthropic's server-side refusal fallback, so if the default model declines a request the API retries on a fallback model automatically.
- Extracted numbers are re-validated locally (Aadhaar checksum, PAN, GSTIN, registration and mobile formats) and staff must review every field before saving.

## Web protections (OWASP Top 10 mapping)

| Risk | Control |
|---|---|
| Broken access control | Server-side permission checks on every action/route; IDs are unguessable cuids; file downloads re-check permissions |
| Cryptographic failures | argon2id, AES-256-GCM, HMAC blind index, HSTS in production, `Secure` cookies |
| Injection | Prisma parameterised queries; the few raw SQL queries use tagged templates (parameterised). zod validation on every input. Spreadsheet exports neutralise formula injection (`=`, `+`, `-`, `@`) |
| Insecure design | Money as decimals with tests; invoices are gapless, versioned on edit and never deleted once issued |
| Misconfiguration | Strict CSP (`script-src 'self'`, no third-party scripts; OCR files are self-hosted), `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, `poweredByHeader` off; env validated at start-up |
| Vulnerable components | Lockfile committed, CI runs `npm ci`; run `npm audit` and Dependabot |
| Authentication failures | Throttling, session revocation, no user enumeration in login errors |
| Integrity failures | No CDN scripts; CI builds from the lockfile |
| Logging and monitoring | Audit log of creates, edits (with before/after), deletes, reveals, exports, imports, logins and backups; viewable by Owner, Manager and Accountant |
| SSRF | The server makes no requests to user-supplied URLs (the Google Maps embed URL is validated against Google's domains) |

CSRF: server actions are protected by Next.js's origin check; JSON route handlers that change data check `Origin`/`Sec-Fetch-Site`.

XSS: React escapes output. The only `dangerouslySetInnerHTML` is JSON-LD on the public site, built from catalogue data and escaped for `<`. The CSP still allows `'unsafe-inline'` scripts because Next.js injects inline bootstrap scripts; moving to nonces would tighten this further.

## Uploads

- Type is decided by **magic bytes**, not by the browser's MIME type or file name. Allowed: JPEG, PNG, WebP, PDF. Size capped by `MAX_UPLOAD_MB` (default 8).
- Files are renamed to random keys, stored outside the web root, and encrypted.
- Imports accept only real `.xlsx` (zip signature) or text `.csv`, up to 5 MB and 5,000 rows.

## Rate limiting

| What | Limit | Where |
|---|---|---|
| Login | 5 per account / 20 per IP per 15 min | Database |
| Website enquiry form | 5 per IP per 10 min, plus a honeypot field | In memory |
| Exports | 60 per user per hour | In memory |
| AI document reading | 30 per user per hour | In memory |

In-memory limits are per process. If you run more than one web instance, add rate limiting at the reverse proxy as well.

## Backups and keys

See [DEPLOYMENT.md](DEPLOYMENT.md#backups). Backups contain encrypted KYC; the keys are what make them readable, so keep keys and backups in different places. Rotate `CRON_SECRET` if it leaks. Rotating `ENCRYPTION_KEY` needs a re-encryption script, which is not included (see LIMITATIONS).

## Reporting

Report vulnerabilities privately to the repository owner rather than in a public issue.
