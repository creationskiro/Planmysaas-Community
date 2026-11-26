# PlanMySaaS Community Edition

Validate a SaaS idea and turn it into a build-ready project blueprint, on your own server with your own AI keys.

This is the free, self-hosted edition of [PlanMySaaS](https://www.planmysaas.com). It includes:

- **Idea validation.** Describe an idea and get a researched report: market, competitors, demand signals, risks, pricing, and a verdict with a score.
- **Project blueprint.** Turn an idea into a full plan: architecture, features, data model, API, UI style, phases, and step-by-step build prompts for your coding AI.
- **Nova.** The assistant that guides you through both.
- **Share links and PDF export** for reports and blueprints.
- **Agents (MCP).** Connect Claude Code, Cursor, Claude Desktop or any MCP client, and let it do the work for you.

What it does not include: Sabha (the AI team that works on your product with you), the Growth dashboard, and the hosted service's admin and billing. Those are part of [PlanMySaaS Cloud](https://www.planmysaas.com).

## Quick start

You need Docker with Compose, and an Anthropic or OpenAI API key.

```bash
git clone https://github.com/creationskiro/planmysaas-community.git
cd planmysaas-community
cp .env.example .env
```

Open `.env` and fill in the **Required** block:

| Variable | What to put |
|---|---|
| `APP_URL`, `NEXT_PUBLIC_APP_URL` | The address people will open, e.g. `http://localhost:3000` |
| `JWT_SECRET` | `openssl rand -hex 32` |
| `AI_KEYS_ENC_KEY` | `openssl rand -hex 32` (a different value) |
| `ANTHROPIC_API_KEY` and/or `OPENAI_API_KEY` | Your key. Anthropic is recommended. |
| `POSTGRES_PASSWORD` | `openssl rand -hex 24` (required; compose refuses to start without it) |

Then:

```bash
docker compose up -d
```

The first start builds the image, enables pgvector, and creates the database tables. Open `APP_URL` and sign up. The first account is yours.

Without SMTP settings, verification and password-reset emails are printed to the log instead of sent:

```bash
docker compose logs app | grep -A6 "\[email\]"
```

## Use it from an AI agent (MCP)

The app is also an MCP server at `<APP_URL>/api/mcp`, so an agent can do everything a member does: create ideas, validate them, turn them into projects, generate blueprints and read the results.

1. In the app, open **Settings → Agents (MCP)** and create a key. It acts as you in the workspace that is open, and is shown once.
2. Connect your agent. For Claude Code:

   ```bash
   claude mcp add --transport http planmysaas https://your-install.example.com/api/mcp \
     --header "X-API-Key: pms_ce_..."
   ```

   For Cursor, Claude Desktop and other clients:

   ```json
   {
     "mcpServers": {
       "planmysaas": {
         "type": "http",
         "url": "https://your-install.example.com/api/mcp",
         "headers": { "X-API-Key": "pms_ce_..." }
       }
     }
   }
   ```

3. Ask it, for example: *"Create an idea for a booking tool for yoga studios, validate it, and if the verdict is good, build the blueprint."*

There are two ways for the agent to work:

| | Tools | AI used |
|---|---|---|
| **On this install's AI** | `create_idea`, `run_validation`, `validation_progress`, `get_validation_report`, `create_project_from_idea`, `create_project`, `run_research`, `generate_blueprint`, `project_status`, `get_blueprint` | The server's key (or the member's own key) |
| **Written by the agent** | `list_ideas`, `next_validation_step`, `submit_section`, `list_projects`, `blueprint_progress`, `next_blueprint_step`, `submit_blueprint_answer` | The agent's own model. No server key is needed; the app checks and saves each step. |

Revoke a key in the same Settings page and the agent loses access at once.

## Configuration

Everything is set through environment variables. `.env.example` lists each one with a short explanation. The ones people usually change:

- **`ALLOW_SIGNUPS=false`** closes sign-up once your team has accounts.
- **`CE_DAILY_VALIDATION_LIMIT`** caps validations per user per day, since every run spends your AI key.
- **SMTP or `RESEND_API_KEY`** to send real emails.
- **`GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`** for Google sign-in. Register `<APP_URL>/api/auth/google/callback` as the redirect URI.
- **Members' own keys.** Each member can add their own Anthropic key under Settings, AI key. Their runs then use it instead of the server key.

### Usage telemetry

Telemetry is **on by default** and anonymous. Once a day the server sends one report to the PlanMySaaS project: the version, counts of users, ideas and projects, which features ran in the last 24 hours, AI calls and tokens per model, and error types by route. It never sends emails, names, IP addresses, idea or blueprint text, chat content, error messages or keys. The complete payload is built in [`src/lib/telemetry/ping.ts`](src/lib/telemetry/ping.ts), so you can check exactly what leaves your server.

The reply tells your install when a newer release is out, shown as a small notice in the top bar.

To turn it off, set `CE_TELEMETRY=false`. The server then makes no calls to PlanMySaaS at all.

### Files

Uploaded and generated files (for example rendered UI screens) are stored on disk in the `uploads` volume. To use Cloudflare R2 or another S3-compatible bucket instead, fill in the `R2_*` variables.

### Database

Compose runs Postgres 16 with pgvector in the `db` volume. To use your own Postgres (15 or newer, with the `vector` extension available), remove the `db` service and set `DATABASE_URL`.

On every start the app runs `prisma db push` to bring the schema up to date. It never accepts a change that would drop data: if an upgrade needs one, the container stops and prints why, so you can back up and decide. Set `SKIP_DB_PUSH=1` to manage the schema yourself.

## Upgrading

```bash
git pull
docker compose up -d --build
```

Back up the `db` volume first:

```bash
docker compose exec db pg_dump -U planmysaas planmysaas > backup.sql
```

## Running without Docker

Node 22 and a Postgres with pgvector:

```bash
npm install --legacy-peer-deps
cp .env.example .env.local   # set DATABASE_URL and the required block
npx prisma db push
npm run dev
```

## Contributing

Bug reports and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md). Report security problems privately as described in [SECURITY.md](SECURITY.md).

## License

The code is licensed under the [GNU Affero General Public License v3.0](LICENSE). If you run a modified version as a service for others, you must offer them its source.

"PlanMySaaS" and its logo are trademarks and are not covered by the code license. See [TRADEMARK.md](TRADEMARK.md).
