# syntax=docker/dockerfile:1
# Multi-stage build: `web` serves the Next.js app; `worker` (full toolchain) runs migrations, seeding, the
# reminder scheduler and nightly backups. Both include pg_dump so "Back up now" works from the web UI.
# `web` is the last stage, so hosts that build without a target (Render) get the web server.
FROM node:22-trixie-slim AS base
RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl ca-certificates postgresql-client \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS deps
COPY package.json package-lock.json ./
COPY scripts/copy-ocr-assets.mjs scripts/
COPY prisma ./prisma
RUN npm ci --no-audit --no-fund

FROM deps AS build
COPY . .
RUN npm run build

FROM deps AS worker
ENV NODE_ENV=production STORAGE_DIR=/app/storage
COPY . .
RUN npx prisma generate && mkdir -p /app/storage /backups && chown -R node:node /app/storage /backups
USER node
CMD ["npm", "run", "worker"]

FROM base AS web
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0 STORAGE_DIR=/app/storage
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
COPY --from=build --chown=node:node /app/assets ./assets
COPY --from=build --chown=node:node /app/prisma ./prisma
COPY --from=build --chown=node:node /app/scripts/backup.sh /app/scripts/restore.sh /app/scripts/migrate.sh /app/scripts/create-owner.mjs /app/scripts/start.sh ./scripts/
# Prisma query engine for the runtime client
COPY --from=build --chown=node:node /app/node_modules/@prisma ./node_modules/@prisma
COPY --from=build --chown=node:node /app/node_modules/.prisma ./node_modules/.prisma
# A self-contained Prisma CLI (same version as the app) so `sh scripts/migrate.sh` works as a pre-deploy step.
# The standalone bundle cannot run the CLI: it traces only what the server imports.
COPY --from=build /app/node_modules/prisma/package.json /tmp/prisma-version.json
RUN npm install --prefix /opt/prisma-cli --no-audit --no-fund --omit=dev "prisma@$(node -p "require('/tmp/prisma-version.json').version")" \
 && rm /tmp/prisma-version.json
ENV PRISMA_BIN=/opt/prisma-cli/node_modules/.bin/prisma CHECKPOINT_DISABLE=1
RUN mkdir -p /app/storage /backups && chown node:node /app/storage /backups
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["sh", "scripts/start.sh"]

