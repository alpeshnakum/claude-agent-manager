# Claude Agent Manager

A live monitoring dashboard and **exocortex** (cross-session memory) for any Claude
Code agent team. Built first for `/Users/alpesh/Desktop/tution/`, but works for any
Claude Code project on any machine.

It does two things:

1. **Web view** — a Next.js dashboard that watches the agent team work in real time:
   internal Planner ↔ worker chat, task board, full history, search, cost tracking,
   per-agent drill-in. Two layouts:
   - `/` — calm chat-style timeline (default, mobile-friendly, PWA-installable)
   - `/advanced` — dense monitoring console (tabs + agent sidebar)
2. **Exocortex** — a `workforce` CLI that the Planner queries before spawning workers
   (`workforce check "X"` warns about past similar work), plus a `SessionStart` hook
   that injects "recent activity" + any queued prompts into every new Planner
   session. The team becomes **stateful across sessions**.

Built on top of Claude Code's own hook system, so there's nothing to re-implement —
the existing `.claude/agents/` workforce keeps running unchanged. We just **listen**.

## Architecture

```
Claude Code session  ──hooks──▶  bin/ingest.js  ──▶  SQLite (.agent-events.db)
                                                              │
                                                ┌─────────────┴─────────────┐
                                                ▼                           ▼
                                        bin/workforce.js              Next.js dashboard
                                        (Planner exocortex)           (CEO web view)
```

- Hooks declared in `<project>/.claude/settings.json`.
- Event DB lives at `<project>/.agent-events.db`.
- Dashboard reads the DB; SSE (`/api/stream`) pushes new events live.

## First-time install (any machine)

Requires **Node 20+**.

```bash
git clone https://github.com/alpeshnakum/claude-agent-manager.git
cd claude-agent-manager
npm install
npm run build
```

That's it for the manager. Now wire your project (next section).

## Add a project (the helper does all the work)

`bin/init-project.js` resolves absolute paths against THIS machine's
`bin/ingest.js`, so the hook commands always point to a working file:

```bash
# Wire any project — idempotent, re-run safe
node bin/init-project.js /path/to/your/project --with-agents --planner
```

What this creates inside `/path/to/your/project/`:

- `.claude/settings.json` — 6 hooks → THIS machine's `bin/ingest.js`
  (`SessionStart`, `UserPromptSubmit`, `PreToolUse`/`PostToolUse` for
  `Task`+`Write|Edit`, `SubagentStop`, `Stop`).
- `.claude/agents/agent-*.md` (with `--with-agents`) — the 11 worker
  files from [`templates/agents/`](./templates/) (David / Alex / Priya /
  Ravi / Emma / Sara / Maya / Liam / Iris / Noah / Aman). **Edit each one
  to match your project's actual stack** — the templates are tuned for
  Next.js 14 + MongoDB + Razorpay + Expo; swap in your own.
- `CLAUDE.md` (with `--planner`) — Planner persona + workflow + the
  exocortex section, copied from [`templates/CLAUDE.md`](./templates/CLAUDE.md).
  Edit the "company / what we build" table to describe your codebase.
- `.agent-events.db` — empty SQLite file the dashboard will populate
  as the team runs.

Skip `--with-agents` / `--planner` if you already have them.

If `.claude/settings.json` already exists, the helper **merges** hooks in
(it won't overwrite your existing settings).

### The 11 starter agents

Shipped in [`templates/agents/`](./templates/agents) — ready to copy and edit:

| Slug | Persona | Hire for |
|---|---|---|
| `agent-backend-api` | David | API route handlers, DB-backed server logic, auth, validation |
| `agent-frontend-web` | Alex | Pages and components, design system usage, forms, data fetching |
| `agent-mobile-app` | Priya | Mobile screens, navigation, API integration, native features |
| `agent-db-architect` | Ravi | Schema design, indexes, multi-tenant data modeling, migrations |
| `agent-qa-tester` | Emma | Tests, type-check, lint, repro bugs, verify changes |
| `agent-security-reviewer` | Sara | Auth/secrets/tenant isolation audits (read-only) |
| `agent-ui-designer` | Maya | UI/UX, design system, wireframes, accessibility |
| `agent-devops` | Liam | Deploy, env config, CI, ops scripts, observability |
| `agent-tech-writer` | Iris | README, API docs, OpenAPI prose, release notes |
| `agent-code-reviewer` | Noah | General code review (bugs, dead code, refactors) |
| `agent-payments` | Aman | Payment provider integration, webhooks, subscription billing |

You can also override the helper's template sources with env vars:

```bash
WORKFORCE_TEMPLATE_AGENTS_DIR=/your/agents \
WORKFORCE_TEMPLATE_PLANNER=/your/CLAUDE.md \
node bin/init-project.js /path/to/project --with-agents --planner
```

## Start the dashboard

```bash
cd claude-agent-manager

# Single project (default = /Users/alpesh/Desktop/tution)
WORKFORCE_PROJECT=/path/to/your/project npm run start
# → http://localhost:4123

# Multi-project (dropdown switcher in the header)
echo 'WORKFORCE_PROJECTS=mytuition=/Users/alpesh/Desktop/tution,coolapp=/Users/alpesh/Desktop/coolapp' >> .env.local
npm run start
```

`.env.local` is auto-loaded by Next.js. See `.env.example` for every supported var.

## Run the Planner (your Claude Code session)

```bash
cd /path/to/your/project
claude
# The SessionStart hook fires; the Planner gets last 10 tasks + any
# queued prompts injected automatically.
```

Watch it work in the dashboard at `http://localhost:4123` (or
`http://<your-LAN-ip>:4123` from your phone).

## End-to-end: a new project from scratch on a fresh machine

```bash
# 1. Manager
git clone https://github.com/alpeshnakum/claude-agent-manager.git
cd claude-agent-manager && npm install && npm run build

# 2. Wire your project (creates .claude/settings.json, agents, CLAUDE.md, DB)
node bin/init-project.js ~/work/my-saas --with-agents --planner

# 3. Tune for your stack
$EDITOR ~/work/my-saas/.claude/agents/agent-backend-api.md   # swap Mongo→Postgres, etc.
$EDITOR ~/work/my-saas/CLAUDE.md                              # update the codebase map

# 4. (Optional) password-protect the dashboard, set a budget
cat > .env.local <<EOF
WORKFORCE_PROJECT=$HOME/work/my-saas
WORKFORCE_PASSWORD=ChooseSomethingStrong
WORKFORCE_BUDGET_DAILY=5
EOF

# 5. Run
npm run start                 # http://localhost:4123
cd ~/work/my-saas && claude   # in another terminal — Planner is now wired
```

## Manual hook config (skip the helper)

If you'd rather wire hooks by hand, put this in your project's
`.claude/settings.json`, replacing `<MANAGER>` with the absolute path to
your local clone of this repo:

```json
{
  "hooks": {
    "SessionStart":     [{ "hooks": [{ "type": "command", "command": "node <MANAGER>/bin/ingest.js SessionStart" }] }],
    "UserPromptSubmit": [{ "hooks": [{ "type": "command", "command": "node <MANAGER>/bin/ingest.js UserPromptSubmit" }] }],
    "PreToolUse": [
      { "matcher": "Task",       "hooks": [{ "type": "command", "command": "node <MANAGER>/bin/ingest.js PreToolUse" }] },
      { "matcher": "Write|Edit", "hooks": [{ "type": "command", "command": "node <MANAGER>/bin/ingest.js PreToolUse" }] }
    ],
    "PostToolUse": [
      { "matcher": "Task",       "hooks": [{ "type": "command", "command": "node <MANAGER>/bin/ingest.js PostToolUse" }] },
      { "matcher": "Write|Edit", "hooks": [{ "type": "command", "command": "node <MANAGER>/bin/ingest.js PostToolUse" }] }
    ],
    "SubagentStop": [{ "hooks": [{ "type": "command", "command": "node <MANAGER>/bin/ingest.js SubagentStop" }] }],
    "Stop":         [{ "hooks": [{ "type": "command", "command": "node <MANAGER>/bin/ingest.js Stop" }] }]
  }
}
```

## CLI

```bash
node bin/workforce.js summary [--recent N]            # last N tasks
node bin/workforce.js check "<task description>"      # BEFORE spawning — duplicate detector
node bin/workforce.js search "<query>"                # FTS5 across briefs + reports
node bin/workforce.js agent <agent-name>              # one agent's track record
node bin/workforce.js cost [--days N]                 # token + $ totals by agent/day
node bin/workforce.js budget                          # today's spend vs daily cap
node bin/workforce.js sessions                        # session list
node bin/workforce.js feed [--limit N]                # raw events
```

Add an alias for convenience:

```bash
echo 'alias workforce="node ~/Desktop/claude-agent-manager/bin/workforce.js"' >> ~/.zshrc
```

## Environment

| Variable | Effect |
|---|---|
| `WORKFORCE_PROJECT` | Project root the dashboard monitors (DB = `<root>/.agent-events.db`) |
| `WORKFORCE_PROJECTS` | Comma-separated `label=path` pairs → project switcher dropdown |
| `WORKFORCE_DB` | Absolute DB path (overrides `WORKFORCE_PROJECT`) |
| `WORKFORCE_PASSWORD` | Enable password gate; unset = open dashboard |
| `WORKFORCE_BUDGET_DAILY` | Daily spend cap in USD (banner at 80%+ used) |
| `WORKFORCE_BUDGET_PER_TASK` | Per-task spend cap in USD |
| `WORKFORCE_COST_PER_MTOK` | USD per million tokens for cost estimate (default `6.0`) |

`.env.example` documents every var.

## PWA install on iPhone

1. Open `http://<LAN-IP>:4123` in Safari (or `http://<host>.local:4123`).
2. Share → **Add to Home Screen**.
3. App launches full-screen, no Safari chrome, with the W logo.

## Honest limits

- **Read-only UI.** No clickable hire / fire buttons. The Planner still hires by
  writing a new `agent-*.md` file; the dashboard mirrors that as a "hired" event.
- **No autonomous peer chat.** Claude Code subagents don't talk peer-to-peer — the
  Planner relays. The "internal team conversation" in the feed is that real routing,
  captured from `PostToolUse(Task)` hook payloads.
- **Cost** = `tokens × WORKFORCE_COST_PER_MTOK`. Override the env for exact rate.
- **Single project per dashboard process.** Run multiple processes on different
  ports to monitor several projects at once (or use the in-app switcher to flip
  between them in one window).

## License

MIT — do whatever you want.
