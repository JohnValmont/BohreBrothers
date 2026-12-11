#!/usr/bin/env bash
# Nightly backup: PostgreSQL custom-format dump + uploads folder (files are already AES-256-GCM encrypted at rest).
# Usage: BACKUP_DIR=/backups DATABASE_URL=... STORAGE_DIR=./storage scripts/backup.sh
# Keeps BACKUP_KEEP_DAYS (default 14) days locally. Copy BACKUP_DIR off the machine (rclone/rsync/S3) — a backup on
# the same disk is not a backup. Remember ENCRYPTION_KEY and HMAC_KEY must be stored separately: without them the
# KYC fields and uploaded files in a backup cannot be decrypted.
set -euo pipefail
: "${DATABASE_URL:?DATABASE_URL is required}"
BACKUP_DIR="${BACKUP_DIR:-./backups}"
STORAGE_DIR="${STORAGE_DIR:-./storage}"
KEEP="${BACKUP_KEEP_DAYS:-14}"
STAMP="$(TZ=Asia/Kolkata date +%Y%m%d-%H%M%S)"
mkdir -p "$BACKUP_DIR"
umask 077

# DIRECT_URL (a session-mode or direct connection) is preferred: pg_dump cannot run through a transaction pooler
# such as Supabase's port 6543. Prisma-style parameters (?schema=, ?pgbouncer=) are stripped because libpq rejects
# them; SSL is required unless the host is local.
SRC_URL="${DIRECT_URL:-$DATABASE_URL}"
PGURL="${SRC_URL%%\?*}"
case "$PGURL" in *@localhost*|*@127.0.0.1*|*@db:*|*@\[::1\]*) ;; *) export PGSSLMODE="${PGSSLMODE:-require}" ;; esac

# Only the app schema: hosted Postgres (Supabase) has platform schemas the app role cannot, and need not, dump.
pg_dump --format=custom --no-owner --no-privileges --schema="${PG_SCHEMA:-public}" --file="$BACKUP_DIR/db-$STAMP.dump.partial" "$PGURL"
mv "$BACKUP_DIR/db-$STAMP.dump.partial" "$BACKUP_DIR/db-$STAMP.dump"

# Skipped when uploads live in object storage (BACKUP_SKIP_FILES=1): the bucket is the copy.
if [ -d "$STORAGE_DIR" ] && [ -z "${BACKUP_SKIP_FILES:-}" ]; then
  tar -czf "$BACKUP_DIR/files-$STAMP.tar.gz.partial" -C "$(dirname "$STORAGE_DIR")" "$(basename "$STORAGE_DIR")"
  mv "$BACKUP_DIR/files-$STAMP.tar.gz.partial" "$BACKUP_DIR/files-$STAMP.tar.gz"
fi

# Sanity check: the dump must list tables, otherwise fail loudly.
pg_restore --list "$BACKUP_DIR/db-$STAMP.dump" > "$BACKUP_DIR/.toc"; grep -q 'TABLE DATA public Invoice ' "$BACKUP_DIR/.toc" && rm -f "$BACKUP_DIR/.toc" || { echo "backup verification failed" >&2; exit 1; }

find "$BACKUP_DIR" -maxdepth 1 -type f \( -name 'db-*.dump' -o -name 'files-*.tar.gz' \) -mtime +"$KEEP" -delete
echo "backup ok: $BACKUP_DIR/db-$STAMP.dump"
