#!/bin/sh
# First-run and upgrade step for the Community Edition container.
#
# 1. Make sure pgvector is enabled (Nova memory stores vector(1536) embeddings).
# 2. Bring the database schema up to date with `prisma db push`. It refuses any
#    change that would drop data, and this script never passes
#    --accept-data-loss: if an upgrade needs one, the container stops and says
#    so, and the operator decides.
# 3. Start the server.
#
# Set SKIP_DB_PUSH=1 to manage the schema yourself.
set -eu

: "${DATABASE_URL:?DATABASE_URL is not set. See .env.example.}"
: "${JWT_SECRET:?JWT_SECRET is not set. Generate one with: openssl rand -hex 32}"

PRISMA="node /opt/prisma-cli/node_modules/prisma/build/index.js"
CONFIG="--config /opt/prisma-cli/prisma.config.mjs"

if [ "${SKIP_DB_PUSH:-0}" != "1" ]; then
  echo "[planmysaas] enabling pgvector"
  echo 'CREATE EXTENSION IF NOT EXISTS vector;' | $PRISMA db execute --stdin $CONFIG

  echo "[planmysaas] syncing database schema"
  if ! $PRISMA db push $CONFIG; then
    echo "[planmysaas] schema sync failed. If the message above mentions data loss," >&2
    echo "[planmysaas] back up the database, review the change, and run db push by hand." >&2
    exit 1
  fi

  echo 'CREATE INDEX IF NOT EXISTS "NovaMemory_embedding_hnsw" ON "NovaMemory" USING hnsw (embedding vector_cosine_ops);' \
    | $PRISMA db execute --stdin $CONFIG || echo "[planmysaas] vector index skipped (non-fatal)"
fi

mkdir -p "${STORAGE_DIR:-/data/uploads}"
exec "$@"
