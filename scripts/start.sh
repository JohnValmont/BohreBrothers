#!/bin/sh
# Container entrypoint. With MIGRATE_ON_START=1 (hosts without a pre-deploy step, such as Render's free plan),
# pending migrations are applied before the server starts; a failed migration stops the start.
set -e
if [ "${MIGRATE_ON_START:-}" = "1" ]; then
  sh scripts/migrate.sh
fi
exec node server.js
