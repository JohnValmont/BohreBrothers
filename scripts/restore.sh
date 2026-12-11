#!/usr/bin/env bash
# Restore a backup made by backup.sh. DESTRUCTIVE: replaces the current database contents.
# Usage: DATABASE_URL=... [DIRECT_URL=...] scripts/restore.sh backups/db-20261211-021500.dump [backups/files-20261211-021500.tar.gz]
# Stop the web app and worker first. The same ENCRYPTION_KEY and HMAC_KEY used when the backup was taken must be set.
set -euo pipefail
: "${DATABASE_URL:?DATABASE_URL is required}"
DUMP="${1:?path to db-*.dump}"
FILES="${2:-}"
STORAGE_DIR="${STORAGE_DIR:-./storage}"
# As in backup.sh: prefer DIRECT_URL (pg_restore cannot run through a transaction pooler), drop Prisma parameters.
SRC_URL="${DIRECT_URL:-$DATABASE_URL}"
PGURL="${SRC_URL%%\?*}"
case "$PGURL" in *@localhost*|*@127.0.0.1*|*@db:*|*@\[::1\]*) ;; *) export PGSSLMODE="${PGSSLMODE:-require}" ;; esac
if [ "${CONFIRM:-}" != "yes" ]; then
  read -r -p "This will overwrite the database at ${PGURL##*@}. Type 'restore' to continue: " ans
  [ "$ans" = "restore" ] || { echo "aborted"; exit 1; }
fi
pg_restore --clean --if-exists --no-owner --no-privileges --single-transaction --dbname="$PGURL" "$DUMP"
if [ -n "$FILES" ]; then
  mkdir -p "$STORAGE_DIR"
  tar -xzf "$FILES" -C "$(dirname "$STORAGE_DIR")"
fi
echo "restore complete"
