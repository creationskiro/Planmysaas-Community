<div align="center">

<img src="./docs/logo.svg" alt="PlanMySaaS" width="300" />

# Got a SaaS idea, but stuck on what to do next?

**Which features should it have? How should the app work, screen to screen? What do you build first?**<br/>
**Is it even worth building?** PlanMySaaS answers all of it, before you write a line of code.

PlanMySaaS Community Edition validates your idea, then turns it into a complete, connected blueprint:<br/>
features, user flows, architecture, data model, screens, build phases, and ready-to-paste prompts for your coding AI.

**Open source · Self-hosted · Runs on the AI you already use (any MCP client) · API key optional · Free forever**

[![License: AGPL v3](https://img.shields.io/badge/License-AGPL_v3-FF7A00.svg)](LICENSE)
[![Self-host with Docker](https://img.shields.io/badge/Self--host-Docker%20Compose-1B1B1B)](#-install-in-5-minutes)
[![Runs over MCP](https://img.shields.io/badge/Runs%20over%20MCP-no%20API%20key%20needed-1B1B1B)](#-runs-on-the-ai-you-already-use)
[![Powered by PlanMySaaS](https://img.shields.io/badge/Powered%20by-PlanMySaaS-FF7A00)](https://www.planmysaas.com)
[![GitHub stars](https://img.shields.io/github/stars/creationskiro/planmysaas-community?style=social)](https://github.com/creationskiro/planmysaas-community/stargazers)

[**Is this you?**](#-you-have-an-idea-now-what) ·
[**Run it on your AI**](#-runs-on-the-ai-you-already-use) ·
[**Product tour**](#-product-tour) ·
[**Every feature**](#-every-feature-in-detail) ·
[**vs ChatGPT**](#-why-not-just-ask-chatgpt) ·
[**Install**](#-install-in-5-minutes) ·
[**Community vs Cloud**](#%EF%B8%8F-community-edition-vs-planmysaas-cloud)

</div>

<!-- VIDEO: drag-and-drop the intro video here in GitHub's editor (it becomes a user-attachments link that plays inline). -->

---

## 🤯 You have an idea. Now what?

The idea is clear in your head. The moment you try to start, it isn't:

- **"What features does v1 actually need?"** Everything feels important, so nothing gets cut.
- **"How should the app work?"** Who signs up, what they see first, what happens after they click.
- **"What do I build first, and what can wait?"**
- **"Is anyone going to pay for this?"** Or will it be three months spent on the wrong thing?
- **"How do I explain all this to my developer or my coding AI?"** So it builds what I mean, not what it guesses.

So you open ChatGPT, get a different answer every time, and the idea stays an idea.

**PlanMySaaS is built for exactly this gap, between "I have an idea" and "I know exactly what to build".**

| Your question | What PlanMySaaS gives you |
|---|---|
| Is it worth building? | An honest go / no-go verdict and score from a ~30-section validation report: market, competitors, pricing, risks |
| What features should it have? | Every feature listed, prioritised and specced: user flows, rules, edge cases, definition of done |
| How should the app work? | User journeys, screens and routes, roles and permissions, the data model and APIs behind them |
| What do I build first? | A phased plan from MVP to launch, with dependencies in order |
| How do I hand it to my coding AI? | A prompt pack: one master system prompt, context files, and one prompt per feature |

---

## 🧠 Runs on the AI you already use

**You don't need an API key.** Connect PlanMySaaS to Claude Code, Cursor, Windsurf, VS Code or any other MCP client, and **your own AI does the thinking**, on the plan you already pay for, like Claude Pro/Max or Cursor.

The app supplies the method: it hands your AI one step at a time, checks every answer, sends back anything that falls short, and saves the result as a proper report and blueprint you can browse, version and share.

```bash
claude mcp add --transport http planmysaas http://localhost:3000/api/mcp \
  --header "X-API-Key: pms_ce_..."
```

Then just ask: *"Create an idea for a booking tool for yoga studios, validate it, and if the verdict is good, build the blueprint."*

| How you run the AI | What you need | Good for |
|---|---|---|
| **Your AI client over MCP** | Any MCP client. No API key on the server. | Founders already paying for Claude, Cursor or similar |
| **Your own API key** | An Anthropic or OpenAI key in `.env` (or each member adds their own) | Teams who want the server to run everything in the background, plus Nova chat in the app |

You can mix both on one install. Setup details are in [Let your AI agent drive it](#-let-your-ai-agent-drive-it).

---

## 🎬 Product tour

<div align="center">

<img src="./docs/media/product-tour.webp" alt="PlanMySaaS product tour: validate the idea, research the market, analyse the business, design the architecture, spec every feature, model the data, plan the frontend, phase the build, hand it to your coding AI" width="100%" />

<sub>One idea, nine steps, one connected blueprint. &nbsp;·&nbsp; <a href="./docs/media/product-tour.mp4"><b>▶ Watch in full HD (MP4)</b></a></sub>

</div>

---

## 🧭 Building fast is easy now. Building the *right* product is still hard.

AI has made building faster than ever. Claude Code, Cursor, Lovable and Bolt write code in minutes. But faster output doesn't mean better product decisions. When the product is still loosely defined, speed creates noise instead of momentum.

<table>
<tr>
<td width="50%" valign="top">

**Without a plan**

<img src="./docs/media/before-chaos.webp" alt="Scattered prompts, unclear scope, rework" />

- Prompts pile up: *"add auth + dashboard + billing"*, *"need a marketplace too?"*
- Scope is unclear, so features get built twice
- Disconnected features lead to rebuilds
- Late clarity is the most expensive kind

</td>
<td width="50%" valign="top">

**With PlanMySaaS**

<img src="./docs/media/after-blueprint.webp" alt="A structured product blueprint with features, architecture and phases" />

- Core features are shaped before the build begins
- Technical structure is mapped around the product logic
- Dependencies and priorities are visible up front
- Your team and your AI tools get a clean path to execute

</td>
</tr>
</table>

> **Real progress starts with clarity, not just speed.**

---

## 🔄 How it works

Every stage reads the ones before it. The architecture is built from the validated scope, the data model from the architecture, the specs from both, and the prompts from all of it. **Nothing is generated in isolation.**

<img src="./docs/media/how-it-works.webp" alt="How PlanMySaaS works: your idea, Nova intake, idea validation with about 30 sections, verdict; then the project blueprint in eight stages (research, analysis, product definition, architecture, features, technical design, frontend, phases); then frameworks, documentation and the prompt pack for your coding AI" width="100%" />

### 🗺️ Everything you get, in one map

<img src="./docs/media/blueprint-map.webp" alt="Blueprint map: idea validation, research, analysis, architecture, build spec, frontend, delivery and handoff, with every artifact in each area" width="100%" />

---

## 👥 Who it's for

| You are | Your pain today | What PlanMySaaS gives you |
|---|---|---|
| 🧑‍💻 **Indie founder** | Five ideas, one life. Picking wrong costs months. | A researched *build it / change it / drop it* before you write code, and a plan you can follow alone. |
| ✨ **Vibe coder** | Your AI forgets the plan every few prompts. Feature 12 breaks feature 3. | A master system prompt, context files and one prompt per feature, so your AI builds against the same spec every time. |
| 🏢 **Agency / freelancer** | Discovery takes weeks and every client brief is different. | A repeatable discovery phase: validation, architecture and a phased plan, shared as a link or PDF, with estimates you can defend. |
| 🧠 **Non-technical founder** | You can't judge a database design or an API. | Nova asks the questions you don't know to ask and makes the technical calls, explained in plain words. |
| 🔒 **Team with sensitive ideas** | You can't paste the roadmap into a public chatbot. | Everything runs on your server and lives in your Postgres. |
| 🎓 **Student / no budget** | Consultants and subscriptions are out of reach. | The full method, free. Run it on the AI plan you already have, or pay only for the API calls you make. |

### Built for more than one kind of product

| | |
|---|---|
| 🤖 **AI SaaS** | Prompt flows, model logic, usage limits and AI-assisted product behaviour. |
| 🗂️ **Internal tools** | Dashboards, roles, permissions, workflows and process-heavy systems. |
| 🛒 **Marketplaces** | Buyers, sellers, listings, payments and multi-sided product logic. |
| 🎙️ **Creator platforms** | Content systems, monetization, profiles and audience-facing workflows. |
| 📅 **Service platforms** | Bookings, operations, provider flows, customer journeys and support. |
| 👥 **SaaS for teams** | User roles, modules, integrations and multi-step workflows. |

---

## 🤔 Why not just ask ChatGPT?

**Most AI tools generate pieces. PlanMySaaS gives you connected product thinking.**

ChatGPT, Claude and Gemini are brilliant at answering a question. But planning a product isn't one question. It's hundreds of decisions that have to agree with each other, and a chat window forgets them as fast as you make them.

| | ChatGPT / Claude / Gemini chat | Notion or doc templates | Hiring a consultant | **PlanMySaaS** |
|---|:---:|:---:|:---:|:---:|
| Asks the questions you didn't know to ask | ⚠️ only if you prompt well | ❌ | ✅ | ✅ guided intake by Nova |
| Honest go / no-go verdict with a score | ⚠️ tends to agree with you | ❌ | ✅ | ✅ plus an honest roast |
| Structured market research (TAM/SAM/SOM, competitors, willingness to pay) | ⚠️ one-off answers | ❌ you fill it in | ✅ | ✅ ~30 sections |
| Architecture, data model and API that agree with each other | ❌ drifts between chats | ❌ | ✅ | ✅ consistency-checked |
| Every feature specced with flows, rules and edge cases | ⚠️ one at a time, if you ask | ⚠️ manual | ✅ | ✅ all of them |
| Remembers the whole plan next week | ❌ new chat, new context | ✅ but static | ✅ | ✅ one living project |
| Change one thing, regenerate only what's affected, keep history | ❌ | ⚠️ page history | ❌ | ✅ versions per stage |
| Ready-to-paste prompts for your coding AI | ❌ | ❌ | ❌ | ✅ prompt pack |
| Business plan, PRD, technical spec, investor pitch | ⚠️ copy-paste and reformat | ⚠️ manual | ✅ | ✅ generated from the plan |
| Share with a co-founder, client or investor | ⚠️ a transcript | ✅ | ✅ a deck | ✅ link + PDF |
| Your data stays on your infrastructure | ❌ | ❌ | ⚠️ NDA | ✅ self-hosted |
| Cost | monthly subscription | free–cheap | expensive | **free** + your AI usage |
| Time to a full plan | days of prompting | weeks | weeks | **an afternoon** |

<table>
<tr>
<td width="50%" valign="top">

**Other tools**

- Generate isolated outputs
- Work prompt by prompt
- Leave product decisions disconnected
- Depend on manual stitching
- Leave gaps between planning and execution

</td>
<td width="50%" valign="top">

**PlanMySaaS**

- Connects decisions into one blueprint
- Keeps product logic aligned
- Links scope, priorities and structure
- Cuts manual back-and-forth
- Creates a clear execution path

</td>
</tr>
</table>

> ChatGPT gives you a conversation. PlanMySaaS gives you a document your team, and your AI, can build from.

---

## 🧩 Every feature, in detail

Everything below ships in the Community Edition. Screenshots are from a real sample project.

<br/>

### 1. 🎯 Idea validation — the honest answer, first

<img src="./docs/media/screens/idea-validation.webp" alt="Idea validation: verdict 52/100, PMF score, risk level, SWOT balance, market and validation dimensions" width="100%" />

**What it does.** Describe your idea the way you'd explain it to a friend. **Nova**, the built-in assistant, asks the follow-ups that matter: who pays, where they are, how you'll reach them, what you already know. Then it runs a **source-backed report of about 30 sections**, in dependency order, so later sections build on earlier findings. Sections appear live as they finish; a full report takes 30 to 45 minutes.

**What you get.**

| Area | Sections |
|---|---|
| **Verdict** | Quick verdict · validation score from four signals (product-market fit, business viability, risk, research quality) · executive summary |
| **Problem & customers** | Problem validation · customer personas · jobs to be done · willingness to pay · customer interview plan |
| **Market** | TAM / SAM / SOM with stated assumptions · why now · demand signals · content & SEO landscape |
| **Competition** | Competitive landscape · Porter's 5 Forces · switching costs · positioning |
| **Business** | Business model canvas · unit economics · distribution channels · PMF score |
| **Risk** | Risk register · legal & regulatory · founder-side legal · tech-stack lock-in · talent & hiring feasibility |
| **Reality checks** | Analogies & post-mortems of products that tried this · validation experiments · brand & naming check · founder–market fit · research synthesis |
| **The roast** | The two or three things you're underweighting, written the way a senior peer would say them at 11pm. Every report gets one, even a *build now*. |

**Why it matters.** Most AI tools agree with you. This one is built to find the holes before you spend three months building on top of them. Every section can be regenerated, edited by asking Nova (*"assume B2B only"*), and is versioned.

> **Already shipped something?** Choose **Connect existing product**. Point it at your repo, say what v2 should achieve, and get an upgrade verdict: where you're positioned today, tech debt and maintenance risk, and what to build next.

<br/>

### 2. 🔍 Research — real competitors, scored

<img src="./docs/media/screens/research-competitors.webp" alt="Research engine: opportunity score comparison across competitors and a competitor table" width="100%" />

<table>
<tr>
<td width="50%"><img src="./docs/media/screens/research-problems.webp" alt="Problem discovery" /><br/><b>Problem discovery</b><br/><sub>Problems ranked by severity, with commercial impact and product implication</sub></td>
<td width="50%"><img src="./docs/media/screens/research-market-gaps.webp" alt="Market gaps" /><br/><b>Market gaps</b><br/><sub>Where competitors fall short, and why each gap matters</sub></td>
</tr>
<tr>
<td width="50%"><img src="./docs/media/screens/research-direction.webp" alt="Product direction" /><br/><b>Product direction</b><br/><sub>Best wedge, initial positioning, what to build first, what to delay</sub></td>
<td width="50%"><img src="./docs/media/screens/research-insights.webp" alt="Strategic insights" /><br/><b>Strategic insights</b><br/><sub>Why each insight matters and the action it suggests</sub></td>
</tr>
</table>

**What you get.** Competitors classified as **direct, adjacent, substitute or manual alternative**, each with an opportunity score built from workflow overlap, user overlap, weakness exploitability and differentiation room. Then problem clusters, market gaps, strategic insights, recommended features and a one-screen takeaway: the strongest opportunity, the recommended wedge and the trap to avoid.

**Why it matters.** You find the gap you can win before you pick a feature list, not after.

<br/>

### 3. 📊 Product analysis — the frameworks investors ask about

<img src="./docs/media/screens/analysis-executive.webp" alt="Product analysis executive summary with overall viability and PMF radar" width="100%" />

<table>
<tr>
<td width="50%"><img src="./docs/media/screens/analysis-tam-sam-som.webp" alt="TAM SAM SOM" /><br/><b>TAM / SAM / SOM</b><br/><sub>Directional market sizing with a funnel and the assumptions behind it</sub></td>
<td width="50%"><img src="./docs/media/screens/analysis-swot.webp" alt="SWOT and positioning" /><br/><b>SWOT & positioning</b><br/><sub>Strengths, differentiators, weaknesses and threats with a position statement</sub></td>
</tr>
<tr>
<td width="50%"><img src="./docs/media/screens/analysis-porters.webp" alt="Porter's 5 Forces" /><br/><b>Porter's 5 Forces</b><br/><sub>Radar of competitive pressure, explained force by force</sub></td>
<td width="50%"><img src="./docs/media/screens/analysis-risk-matrix.webp" alt="Risk matrix" /><br/><b>Risk matrix</b><br/><sub>Every risk with likelihood, impact and a mitigation</sub></td>
</tr>
<tr>
<td width="50%"><img src="./docs/media/screens/analysis-pmf.webp" alt="PMF score" /><br/><b>PMF score</b><br/><sub>Six-dimension product-market-fit breakdown</sub></td>
<td width="50%"><img src="./docs/media/screens/analysis-go-to-market.webp" alt="Go-to-market" /><br/><b>Go-to-market</b><br/><sub>Launch approach, pricing strategy, channels and the metrics to track</sub></td>
</tr>
</table>

**What you get.** Nine tabs, each a real framework with charts: **executive summary, SWOT, TAM/SAM/SOM, Porter's 5 Forces, business model canvas, positioning, risk matrix, PMF score and go-to-market**.

**Why it matters.** It's the analysis an investor, co-founder or client will ask for, done before they ask. Re-run it after a round of customer interviews and compare runs.

<br/>

### 4. 🏛️ Architecture — a system you can actually build

<img src="./docs/media/screens/architecture-overview.webp" alt="System architecture overview: nodes, connections, modules, services, shared infrastructure" width="100%" />

<table>
<tr>
<td width="50%"><img src="./docs/media/screens/architecture-canvas.webp" alt="Visual canvas" /><br/><b>Visual canvas</b><br/><sub>Every module, service, store and integration on one draggable diagram</sub></td>
<td width="50%"><img src="./docs/media/screens/architecture-context.webp" alt="System context" /><br/><b>System context</b><br/><sub>Who and what talks to your product</sub></td>
</tr>
<tr>
<td width="50%"><img src="./docs/media/screens/architecture-containers.webp" alt="Containers" /><br/><b>Containers & services</b><br/><sub>Gateways, services, data stores, each with responsibilities</sub></td>
<td width="50%"><img src="./docs/media/screens/architecture-connections.webp" alt="Connections" /><br/><b>Connections map</b><br/><sub>Every dependency edge and what flows across it</sub></td>
</tr>
</table>

**What you get.** A C4-style breakdown in six views: **overview, visual canvas, system context, containers, components and connections**. Services grouped by domain, external integrations, and an opinionated tech stack with one choice per layer and the reason for it. Versioned, so you can regenerate and roll back.

**Why it matters.** Your coding AI stops inventing a new structure every session. It builds into the one you agreed on.

<br/>

### 5. 📋 Feature specs — what every feature must do

<img src="./docs/media/screens/feature-specs.webp" alt="Feature specs: total features, modules, detail depth, workflow coverage and features per module" width="100%" />

<table>
<tr>
<td width="50%"><img src="./docs/media/screens/feature-workflow.webp" alt="Feature workflow" /><br/><b>Feature workflow</b><br/><sub>A numbered user flow for every feature</sub></td>
<td width="50%"><img src="./docs/media/screens/feature-support-workflow.webp" alt="Support workflow" /><br/><b>Supporting workflows</b><br/><sub>Admin and support paths, not just the happy path</sub></td>
</tr>
</table>

**What you get.** Every feature grouped by module, with **user stories, a numbered user flow, business rules, validations, acceptance criteria and edge cases**, plus the roles that use it. Coverage stats show which features still lack a workflow.

**Why it matters.** "Build the booking feature" becomes a spec your AI can't misread.

<br/>

### 6. ⚙️ Technical design — data, services, APIs

<img src="./docs/media/screens/technical-design.webp" alt="Technical design overview: data models, services, API endpoints, background jobs" width="100%" />

<table>
<tr>
<td width="33%"><img src="./docs/media/screens/technical-data-models.webp" alt="Data models" /><br/><b>Data models</b><br/><sub>Every entity, field, type and relation</sub></td>
<td width="33%"><img src="./docs/media/screens/technical-services.webp" alt="Services" /><br/><b>Services</b><br/><sub>Responsibilities and dependencies</sub></td>
<td width="33%"><img src="./docs/media/screens/technical-api.webp" alt="API endpoints" /><br/><b>API endpoints</b><br/><sub>Method, path, auth, purpose</sub></td>
</tr>
</table>

**What you get.** Data models, services, API endpoints and background jobs, **checked for consistency against the architecture** so entity and service names match across every document. Event flows map what happens when, end to end.

**Why it matters.** The most expensive rewrites start with a wrong data model. This one is designed from the features, not guessed.

<br/>

### 7. 🎨 Frontend blueprint — routes, pages, design system

<img src="./docs/media/screens/frontend-blueprint.webp" alt="Frontend blueprint: routes, pages, components, protected and admin routes" width="100%" />

<table>
<tr>
<td width="50%"><img src="./docs/media/screens/frontend-page-specs.webp" alt="Page specs" /><br/><b>Page specs</b><br/><sub>What each page shows, does and links to</sub></td>
<td width="50%"><img src="./docs/media/screens/frontend-wireframes.webp" alt="Wireframes" /><br/><b>Wireframes</b><br/><sub>Layout per page, section by section</sub></td>
</tr>
<tr>
<td width="50%"><img src="./docs/media/screens/frontend-components.webp" alt="Components" /><br/><b>Component tree</b><br/><sub>Reusable layouts and components with their props</sub></td>
<td width="50%"><img src="./docs/media/screens/design-system.webp" alt="Design system" /><br/><b>Design system</b><br/><sub>Colour scales, typefaces, spacing, radius, motion</sub></td>
</tr>
</table>

**What you get.** Routes grouped into public, app and admin, a spec for every page, wireframes, a component tree, and a **design system** ready to hand to your coding AI.

**Why it matters.** Screens stay consistent from the first page to the fiftieth.

<br/>

### 8. 🗓️ Phases — from MVP to launch

<img src="./docs/media/screens/phases-summary.webp" alt="Build plan executive summary: phases, duration, milestones, build readiness" width="100%" />

<table>
<tr>
<td width="50%"><img src="./docs/media/screens/phases-timeline.webp" alt="Phase timeline" /><br/><b>Phase timeline</b><br/><sub>Gantt view of the whole build</sub></td>
<td width="50%"><img src="./docs/media/screens/phases-milestones.webp" alt="Milestones" /><br/><b>Milestones</b><br/><sub>What "done" means for each phase</sub></td>
</tr>
<tr>
<td width="50%"><img src="./docs/media/screens/phases-dependencies.webp" alt="Dependencies" /><br/><b>Dependencies</b><br/><sub>What must ship before what</sub></td>
<td width="50%"><img src="./docs/media/screens/release-plan.webp" alt="Release plan" /><br/><b>Release plan</b><br/><sub>What goes into each version</sub></td>
</tr>
</table>

**What you get.** A phased delivery plan with a **timeline, milestones, exit criteria, per-phase risks, dependencies and a release plan**.

**Why it matters.** You always know what to build next, and when to stop and check before moving on.

<br/>

### 9. 🧩 Frameworks — the thinking behind the plan

<table>
<tr>
<td width="50%"><img src="./docs/media/screens/initiatives.webp" alt="Initiatives and epics" /><br/><b>Initiatives & epics</b><br/><sub>Strategic initiatives broken into epics</sub></td>
<td width="50%"><img src="./docs/media/screens/workflow-maps.webp" alt="Workflow maps" /><br/><b>Event flows</b><br/><sub>Triggers, actions and state for every flow</sub></td>
</tr>
<tr>
<td width="50%"><img src="./docs/media/screens/decision-log.webp" alt="Decision log" /><br/><b>Decision log</b><br/><sub>Every architecture decision with context and alternatives</sub></td>
<td width="50%"><img src="./docs/media/screens/risk-register.webp" alt="Risk register" /><br/><b>Risk register</b><br/><sub>All risks across phases, in one place</sub></td>
</tr>
</table>

**Why it matters.** Six months in, you'll still know *why* you chose what you chose.

<br/>

### 10. 📚 Documentation, versions and tracking

<img src="./docs/media/screens/documentation.webp" alt="Generated business plan document" width="100%" />

<table>
<tr>
<td width="33%"><img src="./docs/media/screens/version-manager.webp" alt="Version manager" /><br/><b>Versions</b><br/><sub>History per stage, compare, roll back</sub></td>
<td width="33%"><img src="./docs/media/screens/backlog.webp" alt="Backlog" /><br/><b>Backlog & feedback</b><br/><sub>Bugs, improvements, change requests</sub></td>
<td width="33%"><img src="./docs/media/screens/activity-tracker.webp" alt="Activity tracker" /><br/><b>Activity tracker</b><br/><sub>What was generated, when</sub></td>
</tr>
</table>

**What you get.** Generate a **business plan, PRD, technical spec, API reference, go-to-market plan, investor pitch or onboarding guide** straight from the blueprint. Copy as Markdown, download as Word, or print to PDF. Every stage keeps its history: regenerate with feedback (*"make this more enterprise"*), compare, roll back.

<br/>

### 11. 🗂️ Artifact Hub — everything in one place

<img src="./docs/media/screens/artifact-hub.webp" alt="Artifact hub: generated artifacts by category with completion tracking" width="100%" />

Every artifact grouped by category (business, product, UX, architecture, data, delivery, docs, AI prompts) with completion tracking. You see what's done and what's missing at a glance, and **Generate All** fills the gaps in one click.

<br/>

### 12. 🤖 Prompt pack — the part you paste into your coding AI

The reason all of the above exists. One click downloads the blueprint as a folder of Markdown. **No code, and no AI tokens spent to build it.**

```
prompt-pack/
├── README.md                     ← how to use the pack
├── 00_MASTER_SYSTEM_PROMPT.md    ← set as your AI tool's system prompt
├── 01_architecture_context.md    ← module map + runtime flow
├── 02_data_model_context.md      ← entities, fields, relations, invariants
├── 03_api_conventions.md         ← error envelope, pagination, idempotency
├── 04_auth_and_access.md         ← roles, sessions, authorization rules
├── 05_ui_conventions.md          ← stack, patterns, design tokens
├── 06_testing_and_quality.md     ← test layers, PR checklist, definition of done
├── features/
│   ├── 01-<feature>.md           ← one prompt per feature: Given/When/Then + definition of done
│   └── …
└── MANIFEST.json                 ← machine-readable index
```

**How to use it:**

1. Set `00_MASTER_SYSTEM_PROMPT.md` as the system prompt in Claude Code, Cursor, Lovable, Bolt, v0 or Copilot.
2. Load the six context files once.
3. Feed `features/` in order, one at a time.
4. Don't move on until the feature's definition of done passes.

Your AI builds against the same spec every time, instead of guessing from the last message.

<br/>

### 13. 🔗 Share it

Send a **read-only link** (optionally password protected) to a co-founder, client or investor, or export the report and blueprint as a **PDF**.

---

## 🔌 Let your AI agent drive it

Your install is also an **MCP server**. Create a key under **Settings → Agents (MCP)** and connect Claude Code, Cursor, Claude Desktop or any MCP client:

```bash
claude mcp add --transport http planmysaas http://localhost:3000/api/mcp \
  --header "X-API-Key: pms_ce_..."
```

Then ask:

> *"Create an idea for a booking tool for yoga studios, validate it, and if the verdict is good, build the blueprint."*

| Mode | What happens | Whose AI pays |
|---|---|---|
| **Written by your agent** (no API key) | The app hands the agent one step at a time (`next_validation_step` → `submit_section`, `next_blueprint_step` → `submit_blueprint_answer`), checks every answer and saves it. | **The agent's own model.** Already paying for Claude Max or Cursor? No server key needed. |
| **On this install's AI** | The agent calls `run_validation`, `generate_blueprint`, `get_blueprint` … and the server does the work in the background. | The server's key, or the member's own key |

With no API key at all you get the full path from idea to build: the validation report and verdict, the core blueprint (product definition, architecture, feature specs, technical design, phases) and the prompt pack, which is assembled without any AI calls. A few extras still use a server key today: Nova chat inside the app, market research for projects started without a validation, and the frontend, frameworks and documentation generators.

Full tool list and setup for other clients: [docs/SELF-HOSTING.md](docs/SELF-HOSTING.md#-use-it-from-claude-code-cursor-or-any-mcp-agent).

---

## 📦 Install in 5 minutes

You need **Docker with Compose**. That's it. An **[Anthropic](https://console.anthropic.com/) or [OpenAI](https://platform.openai.com/api-keys) key** is optional: skip it if you'll run the AI from your MCP client.

```bash
git clone https://github.com/creationskiro/planmysaas-community.git
cd planmysaas-community
cp .env.example .env
```

Generate three secrets:

```bash
openssl rand -hex 32   # → JWT_SECRET
openssl rand -hex 32   # → AI_KEYS_ENC_KEY (a different value)
openssl rand -hex 24   # → POSTGRES_PASSWORD
```

Put them in `.env` (the AI key line is optional):

```bash
APP_URL=http://localhost:3000
NEXT_PUBLIC_APP_URL=http://localhost:3000
JWT_SECRET=<first value>
AI_KEYS_ENC_KEY=<second value>
POSTGRES_PASSWORD=<third value>
ANTHROPIC_API_KEY=sk-ant-...     # optional; and/or OPENAI_API_KEY
```

Start it:

```bash
docker compose up -d
```

The first start builds the image, starts **Postgres 16 with pgvector** and creates every table. Open **http://localhost:3000** and sign up. **The first account is yours.**

No email configured? The verification link is in the log: `docker compose logs app | grep -A6 "\[email\]"`.

Then either:

- **No API key:** create a key under **Settings → Agents (MCP)**, connect your AI client ([how](#-let-your-ai-agent-drive-it)) and ask it to validate your idea and build the blueprint.
- **With an API key:** **Ideas → New idea → describe it → Validate idea.** Once at least half the report is in, press **Build this idea**.

> 📖 **Going to production?** HTTPS, SMTP, Google sign-in, S3/R2 storage, every environment variable, backups, upgrades and troubleshooting: **[docs/SELF-HOSTING.md](docs/SELF-HOSTING.md)**

---

## ⚖️ Community Edition vs PlanMySaaS Cloud

Same planning engine. Two ways to run it.

| | **Community Edition** | **[PlanMySaaS Cloud](https://www.planmysaas.com)** |
|---|:---:|:---:|
| Idea validation (~30 sections, verdict, roast) | ✅ | ✅ |
| Research · analysis · architecture · features · technical design · frontend · phases | ✅ | ✅ |
| Frameworks, documentation, versions, artifact hub | ✅ | ✅ |
| Prompt pack for your coding AI | ✅ | ✅ |
| Nova assistant · share links · PDF | ✅ | ✅ |
| Agents (MCP), including your agent writing with its own model | ✅ | ✅ |
| **Sabha** — an AI team that keeps working on your product with you after the plan | — | ✅ |
| **Growth dashboard** — launch, SEO and site monitoring | — | ✅ |
| Where it runs | your server | our servers |
| AI usage | your MCP client's AI, or your own key | plan credits, or your own AI |
| New features | when you `git pull` | automatic, and first |
| Backups, updates, uptime | you | us |
| Setup | ~5 minutes + a server | sign up and go |
| Price | **free** (AGPL-3.0) | [see pricing](https://www.planmysaas.com/pricing) |
| Best for | full control · data on your infra · tinkerers | founders who'd rather build than run servers |

**Choose Community** if you want full control, your data on your own infrastructure, or you'd rather run it on the AI you already pay for.

**Choose Cloud** if the project is real and your time is better spent on it than on a server: no keys, no upgrades, and **Sabha** and the **Growth dashboard** waiting once the plan is done.

<div align="center">
<br/>

### [→ Try PlanMySaaS Cloud](https://www.planmysaas.com/signup)

<br/>
</div>

---

## 🌐 Beyond the app

Free on [planmysaas.com](https://www.planmysaas.com), no signup needed:

| | |
|---|---|
| 🔍 [**SaaS ideas database**](https://www.planmysaas.com/ideas) | Curated ideas by industry and founder type, each with audience, business model and tech stack. |
| 🛠️ [**Free tools**](https://www.planmysaas.com/tools) | Runway, break-even, pricing, TAM, LTV:CAC, MRR growth, business name, elevator pitch, lean canvas, pitch deck and more. |
| 📘 [**Guides**](https://www.planmysaas.com/guides) | How to validate a SaaS idea, plan your SaaS, price it and take it to market. |
| ✍️ [**Blog**](https://www.planmysaas.com/blogs) | Long-form reads for founders. |
| 🧩 [**Claude Skill**](https://github.com/creationskiro/planmysaas-claude-skill) | `/planmysaas` inside Claude Code: a blueprint as markdown files, no server at all. |

---

## 🛠️ Customise

It's your copy. The parts people change most:

```
src/
├── lib/idea-validation/sections/   ← one file per report section (prompt + schema)
│   ├── registry.ts                 ← which sections run, and in what order
│   └── roast.ts · swot.ts · tam-sam-som.ts · unit-economics.ts · …
├── lib/ai/tasks/                   ← blueprint generators
│   ├── generate-product-definition.ts
│   ├── generate-architecture.ts    ← default tech-stack thinking
│   ├── generate-feature-specs.ts
│   ├── generate-technical-design.ts
│   ├── generate-phase-plan.ts
│   └── generate-prompt-pack.ts
├── lib/builder-pack/compose.ts     ← prompt pack layout (templates, no AI)
└── lib/ai/router.ts                ← model routing: Anthropic first, OpenAI fallback
```

- **Change the default stack** — edit `generate-architecture.ts` to favour the stack your team uses.
- **Add a report section** — copy a file in `sections/`, change its prompt and schema, register it in `registry.ts`.
- **Reshape the prompt pack** — edit `compose.ts`; see the result on the next download, zero tokens spent.
- **Pin or swap models** — `ANTHROPIC_*_MODEL` / `OPENAI_*_MODEL` in `.env`.
- **Cap spending** — `CE_DAILY_VALIDATION_LIMIT` per user per day; `ALLOW_SIGNUPS=false` once your team is in.

---

## 🤝 Contributing

Forks, PRs and issues are all welcome.

1. Fork the repo
2. Change a section prompt, a generator or the UI
3. Run it on a few different ideas
4. Open a PR with what changed, why, and before/after output

**Especially welcome:** sharper prompts for any section · self-hosting recipes (Coolify, Dokploy, Railway, Fly.io, Kubernetes) · UI translations · bug fixes with steps to reproduce.

Every commit needs a DCO sign-off (`git commit -s`), and `npm run typecheck && npm run lint && npm run build` must pass. See [CONTRIBUTING.md](CONTRIBUTING.md). Sabha, the Growth dashboard and billing are Cloud-only, so PRs adding them won't be merged.

🔐 **Security issue?** Don't open a public issue. Use **Security → Report a vulnerability** on this repo. See [SECURITY.md](SECURITY.md).

---

## 📊 Telemetry

**On by default, anonymous, and one line to turn off.**

Once a day your server sends one report: version, counts of users, ideas and projects, which features ran, AI calls and tokens per model, and error types by route. **Never** emails, names, IP addresses, idea or blueprint text, chat content, error messages or keys. The whole payload is built in one file, [`src/lib/telemetry/ping.ts`](src/lib/telemetry/ping.ts), so you can read exactly what leaves.

In return you get an "update available" notice when a new release is out. Set `CE_TELEMETRY=false` and the server makes no calls to PlanMySaaS at all.

---

## 📜 License

[AGPL-3.0](LICENSE). Use it, change it, run it for yourself, your team or your clients. If you run a modified version as a service for other people, share that source with them.

"PlanMySaaS", the logo, and the Nova and Sabha names are trademarks, not covered by the code license. Call your install "PlanMySaaS Community Edition"; a public fork gets its own name. See [TRADEMARK.md](TRADEMARK.md).

---

<div align="center">

### ⭐ If PlanMySaaS saves you a few weekends, star the repo so the next founder finds it.

Built by [@creationskiro](https://github.com/creationskiro) · Plan it, share it, tag [@planmysaas](https://x.com/planmysaas)

**[planmysaas.com](https://www.planmysaas.com)** · **[Self-hosting guide](docs/SELF-HOSTING.md)** · **[Claude Skill](https://github.com/creationskiro/planmysaas-claude-skill)** · **[Try Cloud](https://www.planmysaas.com/signup)**

</div>
