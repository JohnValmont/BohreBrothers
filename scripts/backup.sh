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

# Prisma-style URLs may carry ?schema=public which pg_dump does not understand.
PGURL="${DATABASE_URL%%\?*}"

pg_dump --format=custom --no-owner --no-privileges --file="$BACKUP_DIR/db-$STAMP.dump.partial" "$PGURL"
mv "$BACKUP_DIR/db-$STAMP.dump.partial" "$BACKUP_DIR/db-$STAMP.dump"

if [ -d "$STORAGE_DIR" ]; then
  tar -czf "$BACKUP_DIR/files-$STAMP.tar.gz.partial" -C "$(dirname "$STORAGE_DIR")" "$(basename "$STORAGE_DIR")"
  mv "$BACKUP_DIR/files-$STAMP.tar.gz.partial" "$BACKUP_DIR/files-$STAMP.tar.gz"
fi

# Sanity check: the dump must list tables, otherwise fail loudly.
pg_restore --list "$BACKUP_DIR/db-$STAMP.dump" > "$BACKUP_DIR/.toc"; grep -q 'TABLE DATA public Invoice ' "$BACKUP_DIR/.toc" && rm -f "$BACKUP_DIR/.toc" || { echo "backup verification failed" >&2; exit 1; }

find "$BACKUP_DIR" -maxdepth 1 -type f \( -name 'db-*.dump' -o -name 'files-*.tar.gz' \) -mtime +"$KEEP" -delete
echo "backup ok: $BACKUP_DIR/db-$STAMP.dump"
