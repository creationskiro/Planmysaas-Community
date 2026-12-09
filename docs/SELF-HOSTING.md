# Self-hosting PlanMySaaS Community Edition

The full guide: install step by step, HTTPS, MCP agents, every setting, backups, upgrades and troubleshooting. The short version is in the [README](../README.md#-install).

---

## 📦 Install in 10 minutes

### What you need

- **Docker with Compose v2** — Docker Desktop on macOS/Windows, Docker Engine on Linux. Check with `docker compose version`.
- **An AI to do the writing, one of:**
  - **Any MCP client you already use** (Claude Code, Cursor, Windsurf, VS Code…). No API key needed: your client's model writes the validation and the blueprint, the app checks and saves each step. See [Use it from Claude Code, Cursor or any MCP agent](#-use-it-from-claude-code-cursor-or-any-mcp-agent).
  - **An API key** — [Anthropic](https://console.anthropic.com/) (recommended) or [OpenAI](https://platform.openai.com/api-keys), so the server runs everything itself. With both, OpenAI is also used for embeddings and UI screen images.
- **~2 GB free RAM** for the first image build, and a few GB of disk.
- `git` and `openssl` (already on macOS and most Linux systems).

### Step 1 — Get the code

```bash
git clone https://github.com/creationskiro/planmysaas-community.git
cd planmysaas-community
```

### Step 2 — Create your settings file

```bash
cp .env.example .env
```

### Step 3 — Generate your secrets

Run these and keep the three values apart:

```bash
openssl rand -hex 32   # → JWT_SECRET
openssl rand -hex 32   # → AI_KEYS_ENC_KEY (must differ from JWT_SECRET)
openssl rand -hex 24   # → POSTGRES_PASSWORD
```

### Step 4 — Fill in the required block of `.env`

| Variable | What to put | Example |
|---|---|---|
| `APP_URL` and `NEXT_PUBLIC_APP_URL` | The address people will open. Same value in both. | `http://localhost:3000` |
| `JWT_SECRET` | First value from step 3. Signs login sessions. | `9f2c…` (64 chars) |
| `AI_KEYS_ENC_KEY` | Second value. Encrypts the AI keys members save. | `4b71…` (64 chars) |
| `ANTHROPIC_API_KEY` and/or `OPENAI_API_KEY` | Optional. Leave empty if your MCP client will do the writing. | `sk-ant-…` |
| `POSTGRES_PASSWORD` | Third value. Compose refuses to start without it. | `c0de…` |

Everything else is optional.

### Step 5 — Start it

```bash
docker compose up -d
docker compose logs -f app     # Ctrl+C stops following; the app keeps running
```

The first start takes a few minutes: it builds the image, starts Postgres 16 with pgvector, enables the `vector` extension and creates every table. You're ready when `[planmysaas] syncing database schema` finishes and Next.js says it is listening.

### Step 6 — Check it's up

```bash
curl http://localhost:3000/api/health
# {"status":"ok", ...}
```

### Step 7 — Sign up

Open `APP_URL` and create an account. **The first account is yours.**

No email settings yet? The verification link is printed to the log:

```bash
docker compose logs app | grep -A6 "\[email\]"
```

### Step 8 — Validate your first idea

**Ideas → New idea** → describe it → answer Nova's questions → **Validate idea**. Once at least half the report is in, **Build this idea** turns it into a project blueprint.

### Step 9 — Lock it down

If other people can reach your install:

- `ALLOW_SIGNUPS=false` once your team has accounts, so strangers can't sign up and spend your AI key.
- `CE_DAILY_VALIDATION_LIMIT=5` (or any number) to cap validations per user per day.
- Put it behind HTTPS (next section).

Apply `.env` changes with `docker compose up -d`.

---

## 🌐 Put it on a server with HTTPS

Any Linux VPS with Docker works (2 vCPU / 4 GB RAM is comfortable). Run the install on the server, then put a reverse proxy in front of port 3000.

With [Caddy](https://caddyserver.com/), which gets certificates for you, the whole config is:

```
plan.example.com {
    reverse_proxy localhost:3000
}
```

Set `APP_URL` and `NEXT_PUBLIC_APP_URL` to `https://plan.example.com` and run `docker compose up -d`.

Nginx, Traefik, Coolify and Dokploy work the same way: forward to the `app` container on port 3000. **Never expose the Postgres port to the internet.**

---

## 🔌 Use it from Claude Code, Cursor or any MCP agent

Your install is also an MCP server at `<APP_URL>/api/mcp`. A connected agent can do everything a member does: create ideas, validate them, turn them into projects, generate blueprints and read the results.

**1. Create a key** — in the app, **Settings → Agents (MCP)**. It acts as you, in the open workspace, and is shown once. Keys start with `pms_ce_`.

**2. Connect your agent** — Claude Code:

```bash
claude mcp add --transport http planmysaas https://plan.example.com/api/mcp \
  --header "X-API-Key: pms_ce_..."
```

Cursor, Claude Desktop and other clients:

```json
{
  "mcpServers": {
    "planmysaas": {
      "type": "http",
      "url": "https://plan.example.com/api/mcp",
      "headers": { "X-API-Key": "pms_ce_..." }
    }
  }
}
```

`Authorization: Bearer pms_ce_...` works too.

**3. Ask it:**

> *"Create an idea for a booking tool for yoga studios, validate it, and if the verdict is good, build the blueprint."*

### Two ways for the agent to work

| | Tools | Whose AI does the writing |
|---|---|---|
| **On this install's AI** | `create_idea` · `run_validation` · `validation_progress` · `get_validation_report` · `create_project_from_idea` · `create_project` · `run_research` · `generate_blueprint` · `project_status` · `get_blueprint` | The server's key, or the member's own key |
| **Written by the agent** | `list_ideas` · `next_validation_step` · `submit_section` · `list_projects` · `blueprint_progress` · `next_blueprint_step` · `submit_blueprint_answer` | **The agent's own model.** No server key needed; the app checks and saves each step. |

Already paying for Claude Max or Cursor? Use the second mode: your agent does the writing, the app supplies the method, checks every section and stores the result. With no server key you still get the validation report, the core blueprint (product definition, architecture, feature specs, technical design, phases) and the prompt pack. Nova chat in the app, research for projects started without a validation, and the frontend, frameworks and documentation generators still use a server key today.

Revoke a key on the same Settings page and the agent loses access at once.

---

## ⚙️ Configuration reference

Everything is an environment variable in `.env`; [`.env.example`](../.env.example) explains each one. Apply changes with `docker compose up -d`.

### Required

| Variable | Default | What it does |
|---|---|---|
| `APP_URL` | `http://localhost:3000` | Public address. Used in emails, share links and CSRF checks. |
| `NEXT_PUBLIC_APP_URL` | `http://localhost:3000` | Keep it the same as `APP_URL`. |
| `JWT_SECRET` | — | Signs login sessions. `openssl rand -hex 32`. |
| `AI_KEYS_ENC_KEY` | — | Encrypts members' saved AI keys. Different from `JWT_SECRET`. |
| `ANTHROPIC_API_KEY` | — | Optional. Lets the server run validation, blueprints and Nova itself. Not needed when an MCP client writes. |
| `OPENAI_API_KEY` | — | Optional. Fallback model, plus embeddings and UI screen images. |
| `POSTGRES_PASSWORD` | — | Password for the bundled Postgres. |

### Database

| Variable | Default | What it does |
|---|---|---|
| `POSTGRES_USER` | `planmysaas` | Bundled Postgres user. |
| `POSTGRES_DB` | `planmysaas` | Bundled Postgres database. |
| `DATABASE_URL` | built by Compose | Only for your own Postgres (15+ with `vector`). |
| `SKIP_DB_PUSH` | `0` | `1` stops the automatic schema sync on start. |

### Access and spending

| Variable | Default | What it does |
|---|---|---|
| `ALLOW_SIGNUPS` | `true` | `false` closes sign-up. Existing accounts keep working. |
| `CE_DAILY_VALIDATION_LIMIT` | `0` (no cap) | Validations per user per day. Each one spends your AI key. |
| `PORT` | `3000` | Host port Compose publishes. The container always listens on 3000. |

### Email

Without SMTP or Resend, emails (verify, password reset) are printed to the container log, so a single-user install still works.

| Variable | What it does |
|---|---|
| `SMTP_HOST` · `SMTP_PORT` · `SMTP_USER` · `SMTP_PASS` | Any SMTP provider. `SMTP_REQUIRE_TLS=true` forces TLS. |
| `RESEND_API_KEY` | Use [Resend](https://resend.com) instead of SMTP. |
| `EMAIL_FROM` | Sender, e.g. `"PlanMySaaS <no-reply@yourdomain.com>"`. |
| `SUPPORT_EMAIL` | Reply-to address in emails. |
| `ADMIN_EMAIL` | Gets a mail when someone signs up. |

### Google sign-in

| Variable | What it does |
|---|---|
| `GOOGLE_CLIENT_ID` · `GOOGLE_CLIENT_SECRET` | From Google Cloud Console. Redirect URI: `<APP_URL>/api/auth/google/callback`. |

### File storage

Files (for example rendered UI screens) go to local disk in the `uploads` volume by default.

| Variable | What it does |
|---|---|
| `R2_ACCOUNT_ID` · `R2_ACCESS_KEY_ID` · `R2_SECRET_ACCESS_KEY` · `R2_BUCKET` · `R2_PUBLIC_URL` | Use Cloudflare R2 or any S3-compatible bucket instead. |
| `STORAGE_DRIVER=none` | Turns file storage off. |

### Models (optional)

Leave empty for defaults, or set to pin a model: `ANTHROPIC_FAST_MODEL` · `ANTHROPIC_STANDARD_MODEL` · `ANTHROPIC_DEEP_MODEL` · `ANTHROPIC_BUILDER_MODEL` · `OPENAI_CHAT_MODEL` · `OPENAI_CHEAP_MODEL` · `OPENAI_EMBED_MODEL` · `OPENAI_IMAGE_MODEL_FAST` · `OPENAI_IMAGE_MODEL_PRECISE`.

### Other

| Variable | Default | What it does |
|---|---|---|
| `SHARE_COOKIE_SECRET` | — | Signs the cookie for password-protected share links. |
| `CE_TELEMETRY` | `true` | Anonymous daily usage report. `false` sends nothing. See [Telemetry](../README.md#-telemetry). |

**Members' own keys:** each member can add an Anthropic key under **Settings → AI key**. Their runs then use it instead of the server key. Keys are encrypted at rest with `AI_KEYS_ENC_KEY`.

---

## 💾 Your data, backups and upgrades

Data lives in two Docker volumes: **`db`** (Postgres: every idea, report, blueprint and account) and **`uploads`** (files on disk).

`docker compose down` keeps both. **`docker compose down -v` deletes both.** Don't run it unless you mean it.

**Back up:**

```bash
docker compose exec db pg_dump -U planmysaas planmysaas > backup-$(date +%F).sql
```

**Upgrade:**

```bash
docker compose exec db pg_dump -U planmysaas planmysaas > backup-before-upgrade.sql
git pull
docker compose up -d --build
```

On every start the app runs `prisma db push`. It never accepts a change that would drop data: if an upgrade needs one, the container stops and prints why, so you can back up and decide.

**Your own Postgres:** remove the `db` service from `docker-compose.yml`, set `DATABASE_URL`, and use Postgres 15+ with the `vector` extension available.

### Running without Docker

Node 22 and a Postgres with pgvector:

```bash
npm install --legacy-peer-deps
cp .env.example .env.local     # set DATABASE_URL and the required block
npx prisma db push
npm run dev                     # http://localhost:3000
```

Production without Docker: `npm run build`, then `npm start`.

---

## 🆘 Troubleshooting

| What you see | What to do |
|---|---|
| `Set POSTGRES_PASSWORD in .env` | Add `POSTGRES_PASSWORD` to `.env` (steps 3–4). |
| `JWT_SECRET is not set` | Add it to `.env` and run `docker compose up -d` again. |
| `port is already allocated` | Set `PORT=3100` in `.env`, update `APP_URL` and `NEXT_PUBLIC_APP_URL` to match, run `docker compose up -d`. |
| No verification email | Without SMTP or Resend it's in the log: `docker compose logs app \| grep -A6 "\[email\]"`. |
| `schema sync failed` after an upgrade | The upgrade needs a change that could drop data. Back up, read the message, then run `db push` by hand. |
| Validation fails straight away | No server key? The **Validate idea** button runs on the server's AI, so run validation from your MCP client instead (`next_validation_step`). With a key, check it is valid and has credit. `docker compose logs app` shows the provider's error. |
| Email links point to `localhost` | Set `APP_URL` and `NEXT_PUBLIC_APP_URL`, run `docker compose up -d`. |

Still stuck? [Open an issue](https://github.com/creationskiro/planmysaas-community/issues) with your version (`git rev-parse --short HEAD`), Docker or Node, and the relevant log lines.
