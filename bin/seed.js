#!/usr/bin/env node
/* eslint-disable */
/**
 * Seed the workforce DB with REAL history:
 *   1. Hire events for all 11 agent files that now exist on disk.
 *   2. The health-endpoint demo task we actually ran (planner-relayed sequence).
 *
 * No fabricated tasks. If you want to replay this clean, pass --reset to wipe first.
 */
const path = require("node:path");
const fs = require("node:fs");
const Database = require("better-sqlite3");

const PROJECT = "/Users/alpesh/Desktop/tution";
const AGENTS_DIR = path.join(PROJECT, ".claude/agents");
const DB_PATH = path.join(PROJECT, ".agent-events.db");

const args = process.argv.slice(2);
const reset = args.includes("--reset");

const db = new Database(DB_PATH);
db.pragma("journal_mode = WAL");

if (reset) {
  db.exec(`DELETE FROM events; DELETE FROM tasks; DELETE FROM agents; DELETE FROM sessions;`);
  console.log("Wiped existing data.");
}

const now = Date.now();
const minutesAgo = (m) => new Date(now - m * 60_000).toISOString();
const hoursAgo = (h) => new Date(now - h * 3_600_000).toISOString();

function insertEvent(row) {
  db.prepare(
    `INSERT INTO events (session_id, ts, kind, agent, task_id, tool, brief, report, text, tokens, duration_ms, meta_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    row.session_id || null,
    row.ts,
    row.kind,
    row.agent || null,
    row.task_id || null,
    row.tool || null,
    row.brief || null,
    row.report || null,
    row.text || null,
    row.tokens || null,
    row.duration_ms || null,
    row.meta_json || null
  );
}

function upsertAgent(name, opts = {}) {
  const existing = db.prepare("SELECT name FROM agents WHERE name = ?").get(name);
  if (!existing) {
    db.prepare(
      `INSERT INTO agents (name, role_summary, status, hired_at, file_path) VALUES (?, ?, 'active', ?, ?)`
    ).run(name, opts.role_summary || null, opts.hired_at, opts.file_path || null);
  }
}

function ensureSession(id, opts = {}) {
  const existing = db.prepare("SELECT id FROM sessions WHERE id = ?").get(id);
  if (!existing) {
    db.prepare(
      `INSERT INTO sessions (id, project_root, started_at, ended_at, cwd, source) VALUES (?, ?, ?, ?, ?, ?)`
    ).run(id, PROJECT, opts.started_at, opts.ended_at || null, PROJECT, opts.source || "startup");
  }
}

// --- 1. Hire events for every agent file present in .claude/agents/
const AGENT_PERSONAS = {
  "agent-backend-api": "David — Backend / API developer",
  "agent-frontend-web": "Alex — Frontend web developer",
  "agent-mobile-app": "Priya — Mobile (Expo / React Native) developer",
  "agent-db-architect": "Ravi — Database architect (MongoDB)",
  "agent-qa-tester": "Emma — QA engineer",
  "agent-security-reviewer": "Sara — Security auditor",
  "agent-ui-designer": "Maya — UI / UX designer",
  "agent-devops": "Liam — DevOps / release engineer",
  "agent-tech-writer": "Iris — Technical writer",
  "agent-code-reviewer": "Noah — Senior code reviewer",
  "agent-payments": "Aman — Payments specialist (Razorpay)",
};

const SETUP_SESSION = "setup-session-001";
ensureSession(SETUP_SESSION, { started_at: hoursAgo(2), ended_at: hoursAgo(2) });

const hireFiles = fs
  .readdirSync(AGENTS_DIR)
  .filter((f) => f.startsWith("agent-") && f.endsWith(".md"))
  .sort();

hireFiles.forEach((file, i) => {
  const name = file.replace(/\.md$/, "");
  const filePath = path.join(AGENTS_DIR, file);
  const ts = new Date(now - 2 * 3_600_000 + i * 60_000).toISOString();
  upsertAgent(name, {
    role_summary: AGENT_PERSONAS[name] || null,
    hired_at: ts,
    file_path: filePath,
  });
  insertEvent({
    session_id: SETUP_SESSION,
    ts,
    kind: "hire",
    agent: name,
    tool: "Write",
    text: filePath,
  });
});

// --- 2. Health endpoint demo session (the one we actually ran)
const DEMO_SESSION = "health-endpoint-demo";
ensureSession(DEMO_SESSION, {
  started_at: minutesAgo(75),
  ended_at: minutesAgo(60),
});

// CEO prompt
insertEvent({
  session_id: DEMO_SESSION,
  ts: minutesAgo(75),
  kind: "user_prompt",
  text: "Add GET /api/health to tution-erp (returns status + DB connectivity), then QA it. Additive + reversible.",
});

// Spawn backend
const BE_BRIEF = `You are "David", a senior Backend/API developer working ONLY in /Users/alpesh/Desktop/tution/tution-erp.\n\nTASK: Add GET /api/health\n- Create app/api/health/route.ts\n- Returns { status, timestamp, db } / 200 or 503 on DB error\n- Reuse existing connectToDatabase from lib/db.ts; do not invent a new pattern\n- Run npm run type-check and npm run lint and report results`;
const BE_TASK_ID = "demo-task-be-001";
db.prepare(
  `INSERT INTO tasks (id, session_id, agent, brief, report, status, started_at, ended_at, tokens, duration_ms, outcome)
   VALUES (?, ?, 'agent-backend-api', ?, ?, 'done', ?, ?, ?, ?, 'ok')`
).run(
  BE_TASK_ID,
  DEMO_SESSION,
  BE_BRIEF,
  `Files changed: tution-erp/app/api/health/route.ts (new).\nAPI contract: GET /api/health → 200 { status:"ok", timestamp, db:"connected"|"disconnected" } / 503 on DB error.\nType-check PASS. Lint PASS (no new warnings).\nContract impact: No — additive endpoint, nothing existing depends on it.\nOpen questions: response envelope (apiSuccess/apiError) intentionally bypassed for flat health shape — confirm? .agent/CODEBASE_MAP.md not updated (out of scope).`,
  minutesAgo(74),
  minutesAgo(70),
  36153,
  231962
);
insertEvent({
  session_id: DEMO_SESSION,
  ts: minutesAgo(74),
  kind: "spawn",
  agent: "agent-backend-api",
  task_id: BE_TASK_ID,
  tool: "Task",
  brief: BE_BRIEF,
});
insertEvent({
  session_id: DEMO_SESSION,
  ts: minutesAgo(70),
  kind: "report",
  agent: "agent-backend-api",
  task_id: BE_TASK_ID,
  tool: "Task",
  report: `Files changed: app/api/health/route.ts. type-check PASS, lint PASS. Contract impact: none.`,
  tokens: 36153,
  duration_ms: 231962,
});

// Spawn QA
const QA_BRIEF = `You are "Emma", a meticulous QA engineer. Verify the new GET /api/health endpoint at /Users/alpesh/Desktop/tution/tution-erp.\n\n1) Run type-check + lint.\n2) Confirm route is PUBLIC (middleware allowlist).\n3) Sanity-check response shape + status codes.\nReport: what ran, results per check, verdict.`;
const QA_TASK_ID = "demo-task-qa-001";
db.prepare(
  `INSERT INTO tasks (id, session_id, agent, brief, report, status, started_at, ended_at, tokens, duration_ms, outcome)
   VALUES (?, ?, 'agent-qa-tester', ?, ?, 'done', ?, ?, ?, ?, 'issues')`
).run(
  QA_TASK_ID,
  DEMO_SESSION,
  QA_BRIEF,
  `Type-check PASS. Lint PASS. Route is PUBLIC (middleware allowlist confirmed at middleware.ts).\n\nFOUND: missing 'export const dynamic = "force-dynamic"' → Next.js may statically cache the GET → stale health probe. Sibling routes (e.g. app/api/settings/route.ts) use this pattern.\nMINOR: dead "disconnected" branch (readyState ternary unreachable on success path), unused 'error' var in catch.\n\nVerdict: safe to ship after force-dynamic fix.`,
  minutesAgo(70),
  minutesAgo(68),
  30535,
  133420
);
insertEvent({
  session_id: DEMO_SESSION,
  ts: minutesAgo(70),
  kind: "spawn",
  agent: "agent-qa-tester",
  task_id: QA_TASK_ID,
  tool: "Task",
  brief: QA_BRIEF,
});
insertEvent({
  session_id: DEMO_SESSION,
  ts: minutesAgo(68),
  kind: "report",
  agent: "agent-qa-tester",
  task_id: QA_TASK_ID,
  tool: "Task",
  report: `Type-check PASS. Lint PASS. Route PUBLIC ✓. FOUND BUG: missing force-dynamic → stale cache risk for liveness probe. Verdict: ship after fix.`,
  tokens: 30535,
  duration_ms: 133420,
});

// Planner glue fix (note event)
insertEvent({
  session_id: DEMO_SESSION,
  ts: minutesAgo(66),
  kind: "note",
  agent: null,
  text: 'Planner glue: added export const dynamic = "force-dynamic"; removed unused error var. Re-ran type-check + lint → PASS.',
});

// Session end
insertEvent({
  session_id: DEMO_SESSION,
  ts: minutesAgo(60),
  kind: "session_end",
});

// Stats
const counts = {
  events: db.prepare("SELECT COUNT(*) AS n FROM events").get().n,
  tasks: db.prepare("SELECT COUNT(*) AS n FROM tasks").get().n,
  agents: db.prepare("SELECT COUNT(*) AS n FROM agents").get().n,
  sessions: db.prepare("SELECT COUNT(*) AS n FROM sessions").get().n,
};
console.log("Seeded:", counts);
db.close();
