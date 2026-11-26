// Runtime copy of prisma.config.ts for the container's first-run schema push.
// The image has no TypeScript loader, so this is plain ESM with the same
// settings. It lives in /opt/prisma-cli so "prisma/config" resolves there.
import { defineConfig } from "prisma/config"

export default defineConfig({
  schema: "/app/prisma/schema.prisma",
  datasource: {
    url: process.env.DIRECT_URL ?? process.env.DATABASE_URL,
  },
})
