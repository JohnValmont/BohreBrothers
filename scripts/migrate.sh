#!/bin/sh
# Apply pending Prisma migrations. Uses DIRECT_URL when set, because migrations cannot run through a transaction
# pooler (Supabase port 6543); point DIRECT_URL at the session pooler (port 5432) or a direct connection.
# Render runs this as the web service's pre-deploy command; elsewhere: npm run db:migrate
set -eu
: "${DATABASE_URL:?DATABASE_URL is required}"
DATABASE_URL="${DIRECT_URL:-$DATABASE_URL}"
export DATABASE_URL
if [ -n "${PRISMA_BIN:-}" ]; then
  exec "$PRISMA_BIN" migrate deploy --schema prisma/schema.prisma
fi
exec npx --no-install prisma migrate deploy --schema prisma/schema.prisma
