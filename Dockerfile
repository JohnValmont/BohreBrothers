# syntax=docker/dockerfile:1
# Multi-stage build: `web` serves the Next.js app; `worker` (full toolchain) runs migrations, seeding, the
# reminder scheduler and nightly backups. Both include pg_dump so "Back up now" works from the web UI.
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

FROM base AS web
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0 STORAGE_DIR=/app/storage
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
COPY --from=build --chown=node:node /app/assets ./assets
COPY --from=build --chown=node:node /app/prisma ./prisma
COPY --from=build --chown=node:node /app/scripts/backup.sh /app/scripts/restore.sh ./scripts/
# Prisma query engine for the runtime client (migrations run from the worker image, see docker-compose.yml)
COPY --from=build --chown=node:node /app/node_modules/@prisma ./node_modules/@prisma
COPY --from=build --chown=node:node /app/node_modules/.prisma ./node_modules/.prisma
RUN mkdir -p /app/storage /backups && chown node:node /app/storage /backups
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s CMD node -e "fetch('http://127.0.0.1:3000/en').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]

FROM deps AS worker
ENV NODE_ENV=production STORAGE_DIR=/app/storage
COPY . .
RUN npx prisma generate && mkdir -p /app/storage /backups && chown -R node:node /app/storage /backups
USER node
CMD ["npm", "run", "worker"]
