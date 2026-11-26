# Contributing

Thanks for helping. A few things keep reviews quick.

## Before you start

- For a bug, open an issue with steps to reproduce, what you expected, and what happened. Include your version (`git rev-parse --short HEAD`) and whether you run Docker or Node.
- For a feature, open an issue first so we can agree it fits before you write code.
- Sabha, the Growth dashboard and billing are not part of this edition. Pull requests that add them will not be merged.

## Development

```bash
npm install --legacy-peer-deps
cp .env.example .env.local      # point DATABASE_URL at a local Postgres with pgvector
npx prisma db push
npm run dev
```

Before opening a pull request:

```bash
npm run typecheck
npm run lint
npm run build
```

## Pull requests

- One change per pull request, with a description of what changed and why.
- Use shadcn/ui primitives from `src/components/ui` and Tailwind classes for new UI. Icons come from Lucide; no emoji in the UI.
- Do not use `window.alert`, `confirm` or `prompt`; use the dialogs in `src/components/shared/confirm-dialog.tsx`.
- Never commit secrets or `.env` files.

## Sign-off (DCO)

Every commit must be signed off to certify you wrote it or have the right to submit it under the project's license, per the [Developer Certificate of Origin](https://developercertificate.org/):

```bash
git commit -s -m "Fix share link expiry"
```

This adds a `Signed-off-by: Your Name <you@example.com>` line. Pull requests with unsigned commits cannot be merged.

By contributing you agree that your contribution is licensed under the AGPL-3.0, and that the maintainers may also include it in PlanMySaaS Cloud.
