# syntax=docker/dockerfile:1.7
#
# PlanMySaaS Community Edition image.
#
#   docker compose up -d        (see docker-compose.yml, the supported path)
#
# Stages: deps -> builder (prisma generate + next build, standalone) -> runner.
# The runner holds the standalone server, the Prisma CLI for the first-run
# schema push, and nothing else. No Chromium: the PDF report is printed by the
# reader's own browser.

ARG NODE_VERSION=22
ARG DEBIAN_VERSION=bookworm

# ---- deps ------------------------------------------------------------------
FROM node:${NODE_VERSION}-${DEBIAN_VERSION}-slim AS deps
RUN apt-get update && apt-get install -y --no-install-recommends \
      openssl ca-certificates python3 make g++ \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=development
COPY package.json package-lock.json* ./
RUN --mount=type=cache,target=/root/.npm \
    npm install --ignore-scripts --include=dev --no-audit --no-fund --legacy-peer-deps

# ---- builder ---------------------------------------------------------------
FROM node:${NODE_VERSION}-${DEBIAN_VERSION}-slim AS builder
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
# prisma generate and next build only need a well-formed URL; nothing connects.
ENV DATABASE_URL=postgresql://build:build@localhost:5432/build
ENV JWT_SECRET=build-time-placeholder-not-used-at-runtime
RUN npx prisma generate && npx next build
# The Prisma runtime ships a query compiler for every database it supports,
# plus source maps. This app only talks to Postgres, so keep that one.
RUN cd node_modules/@prisma/client/runtime \
 && find . -maxdepth 1 -name 'query_compiler_*' ! -name '*postgresql*' -delete \
 && find . -maxdepth 1 \( -name '*.map' -o -name 'wasm-compiler-edge*' \) -delete

# ---- prisma-cli --------------------------------------------------------------
# Prisma CLI for the first-run `prisma db push`, kept apart from the
# standalone server's trimmed node_modules so neither overwrites the other.
# Studio's chart and React bundles and the other databases' query compilers
# are never used by `db push`, so they are removed before the runner copies
# the folder. (The CLI requires studio-core and @prisma/dev at load time, so
# those stay.)
FROM node:${NODE_VERSION}-${DEBIAN_VERSION}-slim AS prisma-cli
# openssl must be present at install time: Prisma picks the schema engine
# that matches the OpenSSL it finds, and the runner has OpenSSL 3.
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /opt/prisma-cli
RUN npm init -y >/dev/null \
 && npm install --no-audit --no-fund prisma@7.6.0 dotenv@16.6.1 \
 && cd node_modules \
 && rm -rf chart.js react-dom \
 && find prisma/build -maxdepth 1 -name 'query_compiler_*' ! -name '*postgresql*' -delete \
 && find . -name '*.map' -delete

# ---- runner ----------------------------------------------------------------
FROM node:${NODE_VERSION}-${DEBIAN_VERSION}-slim AS runner
RUN apt-get update && apt-get install -y --no-install-recommends \
      openssl ca-certificates dumb-init curl \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    STORAGE_DIR=/data/uploads

RUN addgroup --system --gid 1001 nodejs \
 && adduser --system --uid 1001 --ingroup nodejs nextjs

# The server runs with plain `node`; npm, npx, corepack and yarn are not
# needed at runtime.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
      /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
      /opt/yarn-* /usr/local/bin/yarn /usr/local/bin/yarnpkg

COPY --from=prisma-cli /opt/prisma-cli /opt/prisma-cli
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=builder --chown=nextjs:nodejs /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/src/generated/prisma ./src/generated/prisma
COPY --from=builder --chown=nextjs:nodejs /app/node_modules/@prisma/client ./node_modules/@prisma/client
COPY --from=builder --chown=nextjs:nodejs /app/node_modules/pdfkit/js/data ./node_modules/pdfkit/js/data
COPY --chown=nextjs:nodejs prisma ./prisma
COPY --chown=nextjs:nodejs docker/prisma.config.mjs /opt/prisma-cli/prisma.config.mjs
COPY --chown=nextjs:nodejs docker/entrypoint.sh /usr/local/bin/entrypoint.sh

RUN find . -maxdepth 3 -name ".env*" -type f -not -name ".env.example" -delete 2>/dev/null || true \
 && chmod +x /usr/local/bin/entrypoint.sh \
 && mkdir -p /data/uploads && chown -R nextjs:nodejs /data

USER nextjs
VOLUME ["/data"]
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD curl -fsS "http://127.0.0.1:${PORT}/api/health" >/dev/null || exit 1

ENTRYPOINT ["dumb-init", "--", "/usr/local/bin/entrypoint.sh"]
CMD ["node", "server.js"]
