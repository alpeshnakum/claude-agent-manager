# Morning briefing — open this first

While you slept I built the workforce dashboard and exocortex you asked for, then
shipped the "next week" upgrades on top: **auth, PWA install, duplicate-detect CLI,
budget guardrails, multi-project switcher, and click-to-queue prompts.** Nothing
committed to git (you said no git ops). Two real artifacts:

1. **Web dashboard** at `/Users/alpesh/Desktop/claude-agent-manager/` (this folder).
2. **Hook wiring + exocortex CLI** in `/Users/alpesh/Desktop/tution/.claude/` and the
   `bin/` directory here.

---

## Start in three commands

```bash
cd /Users/alpesh/Desktop/claude-agent-manager
npm run start        # production build is already done
# open http://localhost:4123  (or http://192.168.1.75:4123 from your phone)
```

If you'd rather hot-reload while tweaking: `npm run dev` (same port).

### Optional config (`.env.local` — see `.env.example`)

```bash
WORKFORCE_PASSWORD=changeme          # enable login (default: open)
WORKFORCE_BUDGET_DAILY=5             # daily $ cap → banner at 80% and over
WORKFORCE_BUDGET_PER_TASK=1          # per-task $ cap
WORKFORCE_COST_PER_MTOK=6.0          # blended rate; override for exact pricing
WORKFORCE_PROJECTS=tution=/Users/alpesh/Desktop/tution   # multi-project switcher
```

## What's new since the first build

1. **Password auth.** Set `WORKFORCE_PASSWORD=…` in `.env.local`. Login page at
   `/login`, signed HttpOnly cookie, 14-day lifetime. Without the env var, dashboard
   stays open — same as before.
2. **PWA install.** Open on iPhone Safari → Share → "Add to Home Screen." Opens
   full-screen with the W logo. `/manifest.webmanifest` + `/icon.svg` + `/apple-icon.svg`.
3. **Duplicate-detect CLI.** `workforce check "<task>"` runs before spawning a worker
   and warns about past similar work ("STRONG OVERLAP / MINOR / PROCEED"). Planner now
   documented to use it. Saves tokens + avoids re-doing work.
4. **Budget guardrails.** Daily + per-task USD caps from env vars. Top banner appears
   on dashboard when ≥ 80% of daily used (yellow) or over (red).
   `workforce budget` CLI for the same data.
5. **Multi-project switcher.** Set `WORKFORCE_PROJECTS=label=path,label=path…` to add
   a project dropdown in the header. Switches DB via `?project=…` URL param.
6. **Click-to-queue.** Composer input above the footer of the simple view. Type a
   prompt → ↩ → it's written to `tution/.claude/.workforce-queue.jsonl`. The
   SessionStart hook injects it into the next Planner session as a CEO request,
   then archives it to `.workforce-queue.processed.jsonl`. So you can leave notes
   from your phone and the Planner picks them up next time you open Claude.

---

## What you'll see

Open `http://localhost:4123`. **Chat-style** view (simple, calm, world-class):

- **Thin header** — single-line status: "working" / "idle" / "needs review", subtitle
  with what just happened. Buttons for ⌘K search, the agent drawer, and a quiet
  link to `/advanced` if you ever want the dense dashboard.
- **Welcome card** — short hello at the top of the conversation.
- **Chat timeline** — every message, top to bottom. You (CEO) on the right in brand
  color, Planner + workers on the left with colored avatars (David, Alex, Priya, Ravi,
  Emma, Sara, Maya, Liam, Iris, Noah, Aman). Day separators ("Today", "Yesterday").
  Long messages truncate to 4 lines; click any bubble to expand. Token + duration +
  cost shown inline.
- **Live ribbon at the bottom** — "Team is working — 1 active task." Cost + agent count.
- **Cmd-K** — opens a Linear-style search palette with highlighted hits.
- **11-agents button** — slides in a drawer with persona cards (name, role, last task,
  tokens, cost). Hire/fire instructions at the bottom.

The seed data shows the **health endpoint demo** we ran earlier today (real backend →
QA → planner-fix sequence), plus the 11 hire events for each agent.

### If you miss the dense monitoring view

It's still there — `/advanced` (tabs for Feed / Tasks / History / Cost / Sessions /
Search, plus left-side agent list). Use whichever fits the moment.

---

## Your renamed agent roster

All agents now use the `agent-` prefix (your request). They live at
`/Users/alpesh/Desktop/tution/.claude/agents/`.

| Slug | Persona | Hire for |
|---|---|---|
| `agent-backend-api` | David | Next.js API, Mongoose models, JWT/auth, server-side Zod |
| `agent-frontend-web` | Alex | Next.js web pages/components, shadcn/Radix, SWR, forms |
| `agent-mobile-app` | Priya | Expo/React Native screens, expo-router, NativeWind |
| `agent-db-architect` | Ravi | MongoDB schema/models, indexes, multi-tenant data modeling |
| `agent-qa-tester` | Emma | Tests, type-check, lint, reproduce bugs, verify changes |
| `agent-security-reviewer` | Sara | Audit auth, JWT, multi-tenant isolation (read-only) |
| `agent-ui-designer` | Maya | UI/UX, design system, shadcn / NativeWind tokens, wireframes |
| `agent-devops` | Liam | Deploy (Vercel + Expo EAS), env, CI, ops scripts |
| `agent-tech-writer` | Iris | README, API docs, OpenAPI prose, release notes |
| `agent-code-reviewer` | Noah | General code review (bugs, dead code, refactors) |
| `agent-payments` | Aman | Razorpay specialist (orders, webhooks, signatures) |

The Project Planner is **still the main Claude Code session** you talk to (not a
subagent). Open Claude from `/Users/alpesh/Desktop/tution/` and you ARE the team head.

---

## How the upgrades help me work

When the Planner starts a new session, the `SessionStart` hook now injects a
"recent workforce activity" summary — last 10 tasks, who did them, outcomes. So I
wake up to context every session, not amnesia. Beyond that, before spawning a
worker I can run `workforce search` to check whether we've already solved a similar
task, and `workforce agent <name>` to see how that worker has performed historically
(token cost, outcome rate). This makes routing data-driven, not guesswork.

---

## Files I created

```
/Users/alpesh/Desktop/claude-agent-manager/
├── README.md                          how the system works
├── WAKE_UP.md                         this file
├── package.json                       Next.js + better-sqlite3 + Tailwind
├── tsconfig.json
├── next.config.mjs
├── tailwind.config.ts
├── postcss.config.mjs
├── bin/
│   ├── ingest.js                      Claude Code hook receiver (writes to SQLite)
│   ├── workforce.js                   Planner exocortex CLI
│   └── seed.js                        Seed real history (--reset wipes first)
├── lib/
│   ├── db.ts                          SQLite schema + open helper
│   ├── queries.ts                     Server-only DB queries
│   └── format.ts                      Tokens/cost/time formatting
├── app/
│   ├── layout.tsx                     Root layout (dark theme)
│   ├── page.tsx                       Main dashboard server component
│   ├── globals.css                    Tailwind + scrollbar + animations
│   └── api/
│       ├── dashboard/route.ts         Full snapshot for client refresh
│       ├── events/route.ts            Poll for new events
│       ├── stream/route.ts            SSE: new events pushed every 1.5s
│       ├── search/route.ts            FTS5 search
│       └── task/[id]/route.ts         Drill-in: task + linked events
└── components/
    ├── Dashboard.tsx                  THE main UI: sidebar, tabs, panels, SSE
    └── ui.tsx                         Card, Pill, StatusDot, TabList, etc.

/Users/alpesh/Desktop/tution/
├── CLAUDE.md                          (UPDATED: new roster + exocortex section)
├── .claude/
│   ├── settings.json                  (NEW: 6 hooks → bin/ingest.js)
│   └── agents/
│       ├── agent-backend-api.md       (renamed from backend-api-dev)
│       ├── agent-frontend-web.md      (renamed from frontend-dev)
│       ├── agent-mobile-app.md        (renamed from mobile-dev)
│       ├── agent-db-architect.md      (renamed)
│       ├── agent-qa-tester.md         (renamed)
│       ├── agent-security-reviewer.md (renamed)
│       ├── agent-ui-designer.md       (NEW)
│       ├── agent-devops.md            (NEW)
│       ├── agent-tech-writer.md       (NEW)
│       ├── agent-code-reviewer.md     (NEW)
│       └── agent-payments.md          (NEW)
├── WORKLOG.md                         (from earlier health-endpoint demo)
└── .agent-events.db                   (NEW: event DB, seeded with real history)
```

The earlier `tution-erp/app/api/health/route.ts` is still in your working tree
on `main` (not committed). Keep it or `rm` it — same as I left it last night.

---

## Try the loop end-to-end

1. **Open Claude** at the parent folder:
   ```bash
   cd /Users/alpesh/Desktop/tution && claude
   ```
   You should immediately see "Recent workforce activity (last N tasks)" injected
   by the SessionStart hook.

2. **Give the Planner a small task**, e.g.
   > "Add a /api/version endpoint that returns the package.json version."
   The Planner delegates to `agent-backend-api`, you watch the spawn + report
   appear in the **Live Feed** of the dashboard in real time, then the Planner
   sends it to `agent-qa-tester`, and you see the verdict.

3. **Check the dashboard** — token cost and cost per agent update; the task lands
   in **Tasks → Open** then moves to **Recently completed**.

---

## Decisions I made (so you don't have to ask)

- **Standalone Next.js project** rather than slot-into-tution-erp — matches the
  `claude-agent-manager` directory name and makes the dashboard reusable across
  any future Claude Code project.
- **No auth** — local dev tool on `localhost:4123`. Add gating later if you ever
  port-forward it.
- **Port 4123** — out of the way of common Next dev ports (3000–3001) and your
  tution apps. Change in `package.json` if you want.
- **Sonnet for all workers** in `model:` frontmatter — cost-conscious default. The
  Planner (main session) is whatever model you run Claude Code with.
- **Cost estimate** uses a blended sonnet rate (USD 6 per Mtok). Override via
  `WORKFORCE_COST_PER_MTOK` env var when you want exact pricing.
- **Hire / fire reflection** uses `PostToolUse(Write)` and inspects file paths
  matching `.claude/agents/*.md` — so the dashboard automatically logs hire
  events when the Planner creates a new agent file, and archive events when one
  moves to `_archived/`.

---

## Known limits (honest list)

- **Read-only UI.** Hiring/firing happens via the Planner writing agent files; the
  dashboard mirrors but does not let you click "hire" yet. That's the Level 2
  Agent SDK build — we explicitly chose Level 1 instead.
- **Single-project view per dashboard instance.** Run two instances on different
  ports + `WORKFORCE_PROJECT` env to monitor multiple projects.
- **No Sentry/error tracking.** Errors during ingest fall through silently (by
  design — hooks must never block Claude Code). If something seems wrong, run
  `node bin/ingest.js < some_event.json` manually to debug.
- **Token counts** depend on what `PostToolUse(Task)` returns in the
  `tool_response`. If a future Claude Code version changes the field name, edit
  `bin/ingest.js` near the `tokens =` line; the dashboard adapts automatically.
- **No realtime peer-to-peer agent chat.** Subagents don't talk to each other in
  Claude Code — the Planner routes between them. The "internal conversation"
  in the feed is that real routing.

---

## If something breaks

| Symptom | Try |
|---|---|
| Dashboard shows "Cannot open workforce DB" | DB hasn't been created. Run `node bin/seed.js --reset` to re-seed. |
| Feed isn't updating | Top right "Live" dot — if it's "Disconnected", port is in use or the SSE route crashed. Restart `npm run dev`. |
| Hook seems to do nothing | Verify Claude Code is launched from `/Users/alpesh/Desktop/tution` (hooks load from project root). Then in another terminal, `tail -f /Users/alpesh/Desktop/tution/.agent-events.db-journal` while you ask the Planner something. |
| Want to wipe history and start clean | `rm /Users/alpesh/Desktop/tution/.agent-events.db*` then re-seed (or just let it rebuild empty). |
| Want exact cost (not blended estimate) | `WORKFORCE_COST_PER_MTOK=3.0 npm run start` (or whatever your rate is). |

---

Sleep well. I tested everything end-to-end: hooks → DB → CLI → SSE → UI. The
build succeeds, type-check is clean, the seed data renders, the CLI subcommands
all return real output. When you wake, you should just have to run `npm run start`.
