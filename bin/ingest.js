#!/usr/bin/env node
/* eslint-disable */
/**
 * Claude Code hook ingest. Reads a single JSON payload on stdin (the hook event),
 * writes structured rows into the project's .agent-events.db, and (for SessionStart)
 * prints back additionalContext so the Planner starts a session aware of recent work.
 *
 * Usage (as a hook command):
 *   node /path/to/bin/ingest.js [optional-kind-hint]
 *
 * Environment:
 *   WORKFORCE_DB        absolute path to event DB. If unset, derived from project cwd.
 *   WORKFORCE_PROJECT   project root override.
 *
 * MUST NOT throw out of the script. Hooks that error can hang Claude Code; we always
 * exit 0 except in catastrophic situations and even then we don't write to stderr in a
 * way that confuses the agent.
 */

const path = require("node:path");
const fs = require("node:fs");
const crypto = require("node:crypto");

let Database;
try {
  Database = require("better-sqlite3");
} catch (e) {
  // Dependency not installed yet; do nothing rather than blow up the user's session.
  process.exit(0);
}

const DEFAULT_PROJECT = "/Users/alpesh/Desktop/tution";

function resolveDbPath(cwd) {
  if (process.env.WORKFORCE_DB) return process.env.WORKFORCE_DB;
  const root = process.env.WORKFORCE_PROJECT || cwd || DEFAULT_PROJECT;
  return path.join(root, ".agent-events.db");
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  project_root TEXT NOT NULL,
  started_at TEXT NOT NULL,
  ended_at TEXT,
  cwd TEXT,
  source TEXT
);
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT,
  ts TEXT NOT NULL,
  kind TEXT NOT NULL,
  agent TEXT,
  task_id TEXT,
  tool TEXT,
  brief TEXT,
  report TEXT,
  text TEXT,
  tokens INTEGER,
  duration_ms INTEGER,
  meta_json TEXT
);
CREATE INDEX IF NOT EXISTS idx_events_session ON events(session_id);
CREATE INDEX IF NOT EXISTS idx_events_ts ON events(ts);
CREATE INDEX IF NOT EXISTS idx_events_kind ON events(kind);
CREATE INDEX IF NOT EXISTS idx_events_agent ON events(agent);
CREATE INDEX IF NOT EXISTS idx_events_task ON events(task_id);
CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  session_id TEXT,
  agent TEXT NOT NULL,
  brief TEXT,
  report TEXT,
  status TEXT NOT NULL DEFAULT 'in_progress',
  started_at TEXT NOT NULL,
  ended_at TEXT,
  tokens INTEGER,
  duration_ms INTEGER,
  outcome TEXT
);
CREATE INDEX IF NOT EXISTS idx_tasks_agent ON tasks(agent);
CREATE INDEX IF NOT EXISTS idx_tasks_session ON tasks(session_id);
CREATE INDEX IF NOT EXISTS idx_tasks_started ON tasks(started_at);
CREATE TABLE IF NOT EXISTS agents (
  name TEXT PRIMARY KEY,
  role_summary TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  hired_at TEXT,
  archived_at TEXT,
  file_path TEXT
);
CREATE VIRTUAL TABLE IF NOT EXISTS events_fts USING fts5(
  text, brief, report, agent, kind,
  content='events', content_rowid='id'
);
CREATE TRIGGER IF NOT EXISTS events_ai AFTER INSERT ON events BEGIN
  INSERT INTO events_fts(rowid, text, brief, report, agent, kind)
  VALUES (new.id, COALESCE(new.text,''), COALESCE(new.brief,''),
          COALESCE(new.report,''), COALESCE(new.agent,''), COALESCE(new.kind,''));
END;
CREATE TRIGGER IF NOT EXISTS events_ad AFTER DELETE ON events BEGIN
  INSERT INTO events_fts(events_fts, rowid, text, brief, report, agent, kind)
  VALUES('delete', old.id, COALESCE(old.text,''), COALESCE(old.brief,''),
          COALESCE(old.report,''), COALESCE(old.agent,''), COALESCE(old.kind,''));
END;
CREATE TRIGGER IF NOT EXISTS events_au AFTER UPDATE ON events BEGIN
  INSERT INTO events_fts(events_fts, rowid, text, brief, report, agent, kind)
  VALUES('delete', old.id, COALESCE(old.text,''), COALESCE(old.brief,''),
          COALESCE(old.report,''), COALESCE(old.agent,''), COALESCE(old.kind,''));
  INSERT INTO events_fts(rowid, text, brief, report, agent, kind)
  VALUES (new.id, COALESCE(new.text,''), COALESCE(new.brief,''),
          COALESCE(new.report,''), COALESCE(new.agent,''), COALESCE(new.kind,''));
END;
`;

function openDb(cwd) {
  const file = resolveDbPath(cwd);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file);
  db.pragma("journal_mode = WAL");
  db.pragma("synchronous = NORMAL");
  db.exec(SCHEMA);
  return db;
}

function readStdin() {
  return new Promise((resolve) => {
    let data = "";
    let resolved = false;
    const done = (val) => {
      if (resolved) return;
      resolved = true;
      resolve(val);
    };
    // Hook payloads are tiny; if stdin doesn't deliver in 2s, treat as empty.
    const timer = setTimeout(() => done(""), 2000);
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (c) => (data += c));
    process.stdin.on("end", () => {
      clearTimeout(timer);
      done(data);
    });
    process.stdin.on("error", () => {
      clearTimeout(timer);
      done(data);
    });
  });
}

function nowIso() {
  return new Date().toISOString();
}

function shortHash(s) {
  return crypto.createHash("sha1").update(String(s)).digest("hex").slice(0, 12);
}

function truncate(s, n) {
  if (s == null) return null;
  s = String(s);
  return s.length > n ? s.slice(0, n - 1) + "…" : s;
}

function ensureSession(db, payload) {
  const id = payload.session_id || "unknown-session";
  const cwd = payload.cwd || process.env.WORKFORCE_PROJECT || DEFAULT_PROJECT;
  const existing = db.prepare("SELECT id FROM sessions WHERE id = ?").get(id);
  if (!existing) {
    db.prepare(
      `INSERT INTO sessions (id, project_root, started_at, cwd, source)
       VALUES (?, ?, ?, ?, ?)`
    ).run(id, cwd, nowIso(), cwd, payload.source || null);
  }
  return id;
}

function insertEvent(db, row) {
  db.prepare(
    `INSERT INTO events
      (session_id, ts, kind, agent, task_id, tool, brief, report, text, tokens, duration_ms, meta_json)
     VALUES (@session_id, @ts, @kind, @agent, @task_id, @tool, @brief, @report, @text, @tokens, @duration_ms, @meta_json)`
  ).run({
    session_id: row.session_id || null,
    ts: row.ts || nowIso(),
    kind: row.kind,
    agent: row.agent || null,
    task_id: row.task_id || null,
    tool: row.tool || null,
    brief: row.brief || null,
    report: row.report || null,
    text: row.text || null,
    tokens: row.tokens || null,
    duration_ms: row.duration_ms || null,
    meta_json: row.meta_json || null,
  });
}

function upsertAgent(db, name, opts = {}) {
  if (!name) return;
  const existing = db.prepare("SELECT name FROM agents WHERE name = ?").get(name);
  if (!existing) {
    db.prepare(
      `INSERT INTO agents (name, role_summary, status, hired_at, file_path)
       VALUES (?, ?, ?, ?, ?)`
    ).run(
      name,
      opts.role_summary || null,
      opts.status || "active",
      opts.hired_at || nowIso(),
      opts.file_path || null
    );
  } else if (opts.status === "archived") {
    db.prepare(
      `UPDATE agents SET status='archived', archived_at=? WHERE name=?`
    ).run(opts.archived_at || nowIso(), name);
  }
}

function openTask(db, { sessionId, agent, brief }) {
  const taskId = shortHash(`${sessionId}:${agent}:${brief}:${Date.now()}:${Math.random()}`);
  db.prepare(
    `INSERT INTO tasks (id, session_id, agent, brief, status, started_at)
     VALUES (?, ?, ?, ?, 'in_progress', ?)`
  ).run(taskId, sessionId, agent, truncate(brief, 8000), nowIso());
  return taskId;
}

function closeTask(db, { sessionId, agent, brief, report, tokens, durationMs }) {
  // Find the most recent open task for this (session, agent, brief). If none, create.
  const row = db
    .prepare(
      `SELECT id FROM tasks
       WHERE session_id IS ? AND agent = ? AND status='in_progress'
       ORDER BY started_at DESC LIMIT 1`
    )
    .get(sessionId, agent);
  const outcome = inferOutcome(report);
  if (row) {
    db.prepare(
      `UPDATE tasks SET report=?, status='done', ended_at=?, tokens=?, duration_ms=?, outcome=?
       WHERE id=?`
    ).run(
      truncate(report, 40000),
      nowIso(),
      tokens || null,
      durationMs || null,
      outcome,
      row.id
    );
    return row.id;
  }
  // No open row — record as a one-shot completed task.
  const taskId = shortHash(`${sessionId}:${agent}:${brief || ""}:${Date.now()}`);
  db.prepare(
    `INSERT INTO tasks (id, session_id, agent, brief, report, status, started_at, ended_at, tokens, duration_ms, outcome)
     VALUES (?, ?, ?, ?, ?, 'done', ?, ?, ?, ?, ?)`
  ).run(
    taskId,
    sessionId,
    agent,
    truncate(brief, 8000),
    truncate(report, 40000),
    nowIso(),
    nowIso(),
    tokens || null,
    durationMs || null,
    outcome
  );
  return taskId;
}

function inferOutcome(report) {
  if (!report) return null;
  const r = String(report);
  if (/FAIL|error:|exception|Traceback/i.test(r)) return "issues";
  if (/FOUND BUG|needs-fix|critical/i.test(r)) return "issues";
  if (/PASS|done|complete|safe to ship/i.test(r)) return "ok";
  return null;
}

function detectAgentFromWrite(filePath) {
  // .claude/agents/<role>.md => hire <role>
  // .claude/agents/_archived/<role>.md => fire <role>
  if (!filePath) return null;
  const m = filePath.match(/\.claude\/agents\/(?:_archived\/)?([a-zA-Z0-9_-]+)\.md$/);
  if (!m) return null;
  const archived = filePath.includes("_archived");
  return { name: m[1], action: archived ? "fire" : "hire" };
}

function recentSummary(db, limit = 10) {
  const rows = db
    .prepare(
      `SELECT started_at, agent, outcome, status, brief, report
       FROM tasks ORDER BY started_at DESC LIMIT ?`
    )
    .all(limit);
  if (!rows.length) return null;
  const lines = rows.map((r) => {
    const when = (r.started_at || "").slice(0, 16).replace("T", " ");
    const flag = r.status === "in_progress" ? "…" : r.outcome === "issues" ? "⚠" : "✓";
    const brief = (r.brief || "").replace(/\s+/g, " ").slice(0, 80);
    return `${when}  ${flag} ${r.agent.padEnd(18)} ${brief}`;
  });
  return [
    "Recent workforce activity (last " + rows.length + " tasks):",
    ...lines,
  ].join("\n");
}

// Read + consume the dashboard's queued prompts, so the Planner gets them as
// additionalContext at SessionStart. Move the file to .processed so we don't replay.
function consumeQueue(cwd) {
  const dir = path.join(cwd, ".claude");
  const file = path.join(dir, ".workforce-queue.jsonl");
  if (!fs.existsSync(file)) return null;
  let lines;
  try {
    lines = fs.readFileSync(file, "utf8").trim().split("\n").filter(Boolean);
  } catch {
    return null;
  }
  if (!lines.length) return null;
  const items = lines.map((l) => {
    try { return JSON.parse(l); } catch { return { prompt: l }; }
  });
  // archive
  try {
    const processed = path.join(dir, ".workforce-queue.processed.jsonl");
    fs.appendFileSync(processed, lines.join("\n") + "\n", "utf8");
    fs.unlinkSync(file);
  } catch {}
  return items;
}

async function main() {
  const raw = await readStdin();
  let payload = {};
  try {
    payload = raw ? JSON.parse(raw) : {};
  } catch {
    payload = { _raw: raw };
  }
  const hint = process.argv[2] || null;
  const kind = payload.hook_event_name || hint || "unknown";
  const cwd = payload.cwd || process.cwd();
  let db;
  try {
    db = openDb(cwd);
  } catch (e) {
    // DB can't open — silently exit. Hooks must not break Claude Code.
    process.exit(0);
  }

  try {
    const sessionId = ensureSession(db, payload);

    switch (kind) {
      case "SessionStart": {
        insertEvent(db, {
          session_id: sessionId,
          kind: "session_start",
          text: payload.source || "startup",
          meta_json: JSON.stringify({ source: payload.source }),
        });
        // Output additionalContext for the Planner: recent activity + queued prompts.
        const summary = recentSummary(db, 10);
        const queue = consumeQueue(cwd);
        const parts = [];
        if (summary) parts.push(summary);
        if (queue && queue.length) {
          parts.push("");
          parts.push("CEO queued the following from the dashboard (act on these):");
          for (const item of queue) {
            const when = (item.ts || "").slice(0, 16).replace("T", " ");
            parts.push(`- [${when}] ${item.prompt}`);
            insertEvent(db, {
              session_id: sessionId,
              kind: "user_prompt",
              text: "[queued] " + item.prompt,
            });
          }
        }
        if (parts.length) {
          const out = {
            hookSpecificOutput: {
              hookEventName: "SessionStart",
              additionalContext: parts.join("\n"),
            },
          };
          process.stdout.write(JSON.stringify(out));
        }
        break;
      }
      case "UserPromptSubmit": {
        insertEvent(db, {
          session_id: sessionId,
          kind: "user_prompt",
          text: truncate(payload.prompt, 20000),
        });
        break;
      }
      case "PreToolUse": {
        const toolName = payload.tool_name || "";
        if (toolName === "Task") {
          const ti = payload.tool_input || {};
          const agent = ti.subagent_type || "unknown";
          const brief = ti.prompt || "";
          const description = ti.description || "";
          upsertAgent(db, agent);
          const taskId = openTask(db, { sessionId, agent, brief });
          insertEvent(db, {
            session_id: sessionId,
            kind: "spawn",
            agent,
            task_id: taskId,
            tool: "Task",
            brief: truncate(brief, 20000),
            text: description,
          });
        } else if (toolName === "Write" || toolName === "Edit") {
          const fp = payload.tool_input && payload.tool_input.file_path;
          const hire = detectAgentFromWrite(fp);
          if (hire) {
            // we'll record on PostToolUse to confirm it succeeded
          }
          insertEvent(db, {
            session_id: sessionId,
            kind: "tool_use",
            tool: toolName,
            text: fp || null,
          });
        }
        break;
      }
      case "PostToolUse": {
        const toolName = payload.tool_name || "";
        if (toolName === "Task") {
          const ti = payload.tool_input || {};
          const tr = payload.tool_response || {};
          const agent = ti.subagent_type || "unknown";
          const brief = ti.prompt || "";
          // Try to extract report text + tokens from common Claude Code shapes.
          let reportText = "";
          if (typeof tr === "string") reportText = tr;
          else if (typeof tr.content === "string") reportText = tr.content;
          else if (Array.isArray(tr.content)) {
            reportText = tr.content
              .map((c) => (typeof c === "string" ? c : c && c.text) || "")
              .join("\n");
          } else if (tr.text) reportText = tr.text;
          else reportText = JSON.stringify(tr).slice(0, 4000);
          const tokens =
            tr.totalTokens ||
            tr.subagent_tokens ||
            (tr.usage && (tr.usage.total_tokens || tr.usage.totalTokens)) ||
            null;
          const durationMs =
            tr.totalDurationMs || tr.duration_ms || tr.durationMs || null;
          upsertAgent(db, agent);
          const taskId = closeTask(db, {
            sessionId,
            agent,
            brief,
            report: reportText,
            tokens,
            durationMs,
          });
          insertEvent(db, {
            session_id: sessionId,
            kind: "report",
            agent,
            task_id: taskId,
            tool: "Task",
            report: truncate(reportText, 40000),
            tokens: tokens || null,
            duration_ms: durationMs || null,
          });
        } else if (toolName === "Write" || toolName === "Edit") {
          const fp = payload.tool_input && payload.tool_input.file_path;
          const hire = detectAgentFromWrite(fp);
          if (hire) {
            upsertAgent(db, hire.name, {
              status: hire.action === "fire" ? "archived" : "active",
              file_path: fp,
            });
            insertEvent(db, {
              session_id: sessionId,
              kind: hire.action,
              agent: hire.name,
              tool: toolName,
              text: fp,
            });
          }
        }
        break;
      }
      case "SubagentStop": {
        insertEvent(db, {
          session_id: sessionId,
          kind: "stop",
          text: "subagent",
        });
        break;
      }
      case "Stop": {
        insertEvent(db, {
          session_id: sessionId,
          kind: "session_end",
        });
        db.prepare(`UPDATE sessions SET ended_at = ? WHERE id = ?`).run(
          nowIso(),
          sessionId
        );
        break;
      }
      default: {
        insertEvent(db, {
          session_id: sessionId,
          kind: "note",
          text: kind,
          meta_json: JSON.stringify(payload).slice(0, 4000),
        });
      }
    }
  } catch (err) {
    // Last-resort: never break Claude Code. Drop a diagnostic note.
    try {
      insertEvent(db, {
        session_id: payload.session_id || null,
        kind: "note",
        text: "ingest error: " + (err && err.message ? err.message : String(err)),
      });
    } catch {}
  } finally {
    try { db.close(); } catch {}
  }
  process.exit(0);
}

main().catch(() => process.exit(0));
