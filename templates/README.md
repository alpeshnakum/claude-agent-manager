# Templates

The starter files `bin/init-project.js` copies into your project when you pass
`--with-agents` / `--planner`. These are the **real working files** from the
`tution` project (Next.js 14 + MongoDB + Razorpay + Expo). Treat them as a
reference; edit each to match your own stack.

## What's here

```
templates/
├── CLAUDE.md             Planner persona + workflow + exocortex section
└── agents/               11 worker subagent files (each = a hired "employee")
    ├── agent-backend-api.md       David  — Backend / API developer
    ├── agent-frontend-web.md      Alex   — Frontend (web) developer
    ├── agent-mobile-app.md        Priya  — Mobile (Expo / React Native)
    ├── agent-db-architect.md      Ravi   — Database architect (MongoDB)
    ├── agent-qa-tester.md         Emma   — QA engineer
    ├── agent-security-reviewer.md Sara   — Security auditor
    ├── agent-ui-designer.md       Maya   — UI / UX designer
    ├── agent-devops.md            Liam   — DevOps / release engineer
    ├── agent-tech-writer.md       Iris   — Technical writer
    ├── agent-code-reviewer.md     Noah   — Senior code reviewer
    └── agent-payments.md          Aman   — Payments (Razorpay)
```

## How they get into your project

```bash
node bin/init-project.js /path/to/your/project --with-agents --planner
```

That copies:
- All agent files into `<project>/.claude/agents/`
- `CLAUDE.md` into `<project>/CLAUDE.md`

(It won't overwrite files that already exist.)

## What you need to edit per project

1. **Each `agent-*.md`** — the stack details. For example,
   `agent-backend-api.md` mentions Next.js + Mongoose + JWT (`jose`); if your
   project is Rails + Postgres, rewrite the "Stack you own" + "Before you touch
   code" sections accordingly.
2. **`CLAUDE.md`** (the Planner) — the "The company (what we build)" table near
   the top describes the two tution codebases. Replace that with your own
   codebases: paths, framework, DB, billing/auth choices, where the
   authoritative docs live.

The structure of each file (frontmatter `name` / `description` / `tools` /
`model`, then a system prompt body) is what matters — Claude Code reads that
to spawn the subagent. The persona name (David, Alex, …) is purely cosmetic
for the dashboard.

## Hire more / fire some

- **Hire:** add another `agent-<role>.md` in your project's `.claude/agents/`
  (or here in `templates/agents/` if you want it available to every new
  project). Use the same frontmatter shape.
- **Fire:** move a file to `.claude/agents/_archived/`. The Planner stops
  using it; the dashboard logs an "archived" event.

## Pointing the helper at different templates

Two env vars override the defaults:

```bash
WORKFORCE_TEMPLATE_AGENTS_DIR=/my/custom/agents \
WORKFORCE_TEMPLATE_PLANNER=/my/custom/CLAUDE.md \
node bin/init-project.js /path/to/project --with-agents --planner
```
