// Try to load .env files for local dev. In production containers
// (Coolify), env vars are already injected at runtime and dotenv may
// not be present in the trimmed image; failing here would block
// `prisma migrate deploy` at boot. Soft-load + swallow MODULE_NOT_FOUND.
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require("dotenv/config");
} catch {
  // dotenv unavailable — fine in prod where env vars are already set.
}
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    // Runtime queries go through the pooler URL (PgBouncer); migrations
    // need a direct connection because Prisma uses pg_advisory_lock which
    // PgBouncer doesn't proxy. Falls back to DATABASE_URL when DIRECT_URL
    // isn't set (single-endpoint setups).
    url: process.env["DIRECT_URL"] ?? process.env["DATABASE_URL"],
  },
});
