import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Pin React version statically. Without this, eslint-plugin-react@7 tries
  // to auto-detect via `resolveBasedir`, which calls `context.getFilename()` —
  // an API removed in ESLint 10 → "contextOrFilename.getFilename is not a
  // function" crash on every file. Pinning skips detection. Bump this when
  // package.json's react dep crosses a major.
  {
    settings: { react: { version: "19.2" } },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Auto-generated Prisma client — never lint. Re-emitted on every
    // `prisma generate`; rules against it are noise (>2k errors).
    "src/generated/**",
    // _local-archive holds pre-removal backups (see CLAUDE.md "_local" convention).
    // Not shipped, not linted.
    "_local-archive/**",
    "_local/**",
    "src/_local/**",
    // Marketing assets / banners (Puppeteer screenshot pages) are non-product.
    "marketing-launch/**",
  ]),
]);

export default eslintConfig;
