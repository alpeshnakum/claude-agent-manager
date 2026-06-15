# Claude Agent Manager

A live monitoring dashboard and **exocortex** (cross-session memory) for the Claude
Code agent team that powers `/Users/alpesh/Desktop/tution/`.

It does two things:

1. **Web view** — a Next.js dashboard that watches the agent team work in real time:
   internal Planner ↔ worker chat, task board, full history, search, cost tracking,
   per-agent drill-in.
2. **Exocortex** — a CLI (`workforce`) that the Planner queries before spawning
   workers, plus a `SessionStart` hook that injects "recent activity" into every new
   Planner session. The team becomes stateful across sessions.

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

- Hooks declared in `/Users/alpesh/Desktop/tution/.claude/settings.json`.
- Event DB lives at `/Users/alpesh/Desktop/tution/.agent-events.db` by default.
- Dashboard reads the DB; SSE (`/api/stream`) pushes new events live.

## Run the dashboard

```bash
cd /Users/alpesh/Desktop/claude-agent-manager
npm run dev          # http://localhost:4123  (dev, hot reload)
# or
npm run start        # http://localhost:4123  (prod, uses prebuilt bundle)
```

If you've moved to a new machine: `npm install` first.

## Run the CLI (manually)

```bash
cd /Users/alpesh/Desktop/claude-agent-manager
node bin/workforce.js summary --recent 10
node bin/workforce.js search "razorpay webhook"
node bin/workforce.js agent agent-backend-api
node bin/workforce.js cost --days 30
node bin/workforce.js feed --limit 50
node bin/workforce.js sessions
node bin/workforce.js help
```

## Environment

| Variable | Effect |
|---|---|
| `WORKFORCE_DB` | Absolute path to event DB (overrides everything else) |
| `WORKFORCE_PROJECT` | Project root (DB resolves to `<root>/.agent-events.db`) |
| `WORKFORCE_COST_PER_MTOK` | USD per million tokens for cost estimate (default `6.0`) |

Default project: `/Users/alpesh/Desktop/tution`.

## Reusing for other projects

This dashboard is intentionally project-agnostic. To monitor another Claude Code
project:

1. Copy `tution/.claude/settings.json`'s `hooks` block into the new project's
   `.claude/settings.json` (the absolute path to `bin/ingest.js` is the same).
2. Start the dashboard with `WORKFORCE_PROJECT=/path/to/other/project npm run dev`.

Or run multiple dashboards on different ports for different projects.

## Honest limits

- **Read-only** — no hire / fire buttons in the UI. The Planner still does hiring by
  Writing a new agent file; the dashboard mirrors that as a "hired" event.
- **No autonomous peer chat** — Claude Code subagents don't talk peer-to-peer; the
  Planner relays. The "internal team conversation" you see in the feed is that real
  routing, captured from `PostToolUse(Task)` hook payloads.
- **Cost** = `tokens × WORKFORCE_COST_PER_MTOK`. Override the env for exact rate.
- **Single-project view per process** — multi-project federation is a follow-up.
