#!/usr/bin/env node
/* eslint-disable */
/**
 * Planner exocortex CLI. The Planner (and the human CEO) can read the workforce DB
 * with these subcommands. Output is plain text by default, JSON when --json is set.
 *
 * Subcommands:
 *   summary [--recent N]                 short bulletined summary of last N tasks
 *   last [N]                             dump the last N task rows
 *   search <query> [--limit N]           FTS search across events
 *   agent <name>                         per-agent activity + stats
 *   cost [--days N]                      token + duration totals
 *   sessions                             session list
 *   feed [--session ID] [--limit N]      raw recent events
 *
 * Env:
 *   WORKFORCE_DB / WORKFORCE_PROJECT     same as bin/ingest.js
 */

const path = require("node:path");
const fs = require("node:fs");
const Database = require("better-sqlite3");

const DEFAULT_PROJECT = "/Users/alpesh/Desktop/tution";

function resolveDbPath() {
  if (process.env.WORKFORCE_DB) return process.env.WORKFORCE_DB;
  const root = process.env.WORKFORCE_PROJECT || DEFAULT_PROJECT;
  return path.join(root, ".agent-events.db");
}

function openDb() {
  const file = resolveDbPath();
  if (!fs.existsSync(file)) {
    console.error(`workforce: no DB at ${file}`);
    process.exit(1);
  }
  const db = new Database(file, { readonly: true, fileMustExist: true });
  db.pragma("journal_mode = WAL");
  return db;
}

function parseFlag(args, name, defVal) {
  const i = args.indexOf(name);
  if (i === -1) return defVal;
  const v = args[i + 1];
  args.splice(i, 2);
  return v;
}

function hasFlag(args, name) {
  const i = args.indexOf(name);
  if (i === -1) return false;
  args.splice(i, 1);
  return true;
}

function truncate(s, n) {
  if (s == null) return "";
  s = String(s).replace(/\s+/g, " ");
  return s.length > n ? s.slice(0, n - 1) + "…" : s;
}

function fmtTs(s) {
  if (!s) return "";
  return s.slice(0, 16).replace("T", " ");
}

function fmtDur(ms) {
  if (!ms) return "—";
  if (ms < 1000) return ms + "ms";
  const s = Math.round(ms / 100) / 10;
  if (s < 60) return s + "s";
  const m = Math.floor(s / 60);
  const r = Math.round(s - m * 60);
  return m + "m" + (r ? r + "s" : "");
}

function fmtTokens(n) {
  if (!n) return "—";
  if (n < 1000) return String(n);
  if (n < 1_000_000) return (n / 1000).toFixed(1) + "k";
  return (n / 1_000_000).toFixed(2) + "M";
}

// Anthropic pricing varies by model; we don't know which model ran. Use an
// approximation blended for sonnet-class to give a useful $ ballpark. The dashboard
// can re-cost later if exact pricing is wired.
const COST_PER_MTOK = 6.0; // USD per million tokens (rough blended sonnet I+O)
function fmtCost(tokens) {
  if (!tokens) return "$0.00";
  const usd = (tokens / 1_000_000) * COST_PER_MTOK;
  return "$" + usd.toFixed(2);
}

const COMMANDS = {
  summary(args) {
    const json = hasFlag(args, "--json");
    const recent = Number(parseFlag(args, "--recent", "10"));
    const db = openDb();
    const rows = db
      .prepare(
        `SELECT started_at, agent, outcome, status, brief, tokens, duration_ms
         FROM tasks ORDER BY started_at DESC LIMIT ?`
      )
      .all(recent);
    if (json) {
      process.stdout.write(JSON.stringify({ recent: rows }, null, 2));
      return;
    }
    if (!rows.length) {
      console.log("No tasks yet. The team hasn't shipped anything visible to the DB.");
      return;
    }
    console.log(`Recent workforce activity (last ${rows.length} tasks)`);
    console.log(
      "TIME             ✓  AGENT              TOK    DUR   BRIEF"
    );
    for (const r of rows) {
      const flag = r.status === "in_progress" ? "…" : r.outcome === "issues" ? "⚠" : "✓";
      console.log(
        `${fmtTs(r.started_at).padEnd(17)} ${flag}  ${r.agent.padEnd(18)} ${fmtTokens(
          r.tokens
        ).padEnd(6)} ${fmtDur(r.duration_ms).padEnd(5)} ${truncate(r.brief, 80)}`
      );
    }
  },

  last(args) {
    const n = Number(args[0] || "20");
    const db = openDb();
    const rows = db
      .prepare(
        `SELECT * FROM tasks ORDER BY started_at DESC LIMIT ?`
      )
      .all(n);
    process.stdout.write(JSON.stringify(rows, null, 2));
  },

  search(args) {
    const json = hasFlag(args, "--json");
    const limit = Number(parseFlag(args, "--limit", "20"));
    const query = args.join(" ").trim();
    if (!query) {
      console.error("workforce search <query>");
      process.exit(2);
    }
    const db = openDb();
    let rows;
    try {
      rows = db
        .prepare(
          `SELECT e.id, e.ts, e.kind, e.agent, e.task_id,
                  snippet(events_fts, 0, '[', ']', '…', 12) AS hit_text,
                  snippet(events_fts, 1, '[', ']', '…', 12) AS hit_brief,
                  snippet(events_fts, 2, '[', ']', '…', 12) AS hit_report
           FROM events_fts JOIN events e ON e.id = events_fts.rowid
           WHERE events_fts MATCH ?
           ORDER BY e.ts DESC LIMIT ?`
        )
        .all(query, limit);
    } catch (e) {
      // FTS unavailable; fall back to LIKE
      const like = `%${query}%`;
      rows = db
        .prepare(
          `SELECT id, ts, kind, agent, task_id, text AS hit_text, brief AS hit_brief, report AS hit_report
           FROM events
           WHERE text LIKE ? OR brief LIKE ? OR report LIKE ?
           ORDER BY ts DESC LIMIT ?`
        )
        .all(like, like, like, limit);
    }
    if (json) {
      process.stdout.write(JSON.stringify(rows, null, 2));
      return;
    }
    if (!rows.length) {
      console.log(`No matches for "${query}"`);
      return;
    }
    for (const r of rows) {
      console.log(
        `[${fmtTs(r.ts)}] ${r.kind.padEnd(8)} ${(r.agent || "-").padEnd(18)} ${truncate(
          r.hit_text || r.hit_brief || r.hit_report,
          120
        )}`
      );
    }
  },

  agent(args) {
    const json = hasFlag(args, "--json");
    const name = args[0];
    if (!name) {
      console.error("workforce agent <name>");
      process.exit(2);
    }
    const db = openDb();
    const agent = db.prepare("SELECT * FROM agents WHERE name = ?").get(name);
    const tasks = db
      .prepare(
        `SELECT started_at, status, outcome, tokens, duration_ms, brief
         FROM tasks WHERE agent = ? ORDER BY started_at DESC LIMIT 50`
      )
      .all(name);
    const totals = db
      .prepare(
        `SELECT COUNT(*) AS n,
                SUM(COALESCE(tokens,0)) AS tok,
                SUM(COALESCE(duration_ms,0)) AS dur
         FROM tasks WHERE agent = ?`
      )
      .get(name);
    if (json) {
      process.stdout.write(JSON.stringify({ agent, tasks, totals }, null, 2));
      return;
    }
    if (!agent && !tasks.length) {
      console.log(`No record of agent "${name}"`);
      return;
    }
    console.log(`Agent: ${name}`);
    if (agent) {
      console.log(
        `  status=${agent.status}  hired=${fmtTs(agent.hired_at)}  archived=${
          agent.archived_at ? fmtTs(agent.archived_at) : "—"
        }`
      );
    }
    console.log(
      `  tasks=${totals.n}  tokens=${fmtTokens(totals.tok)} (${fmtCost(
        totals.tok
      )})  total-runtime=${fmtDur(totals.dur)}`
    );
    console.log("  recent:");
    for (const t of tasks.slice(0, 15)) {
      const flag = t.status === "in_progress" ? "…" : t.outcome === "issues" ? "⚠" : "✓";
      console.log(
        `    ${fmtTs(t.started_at)} ${flag} ${fmtTokens(t.tokens).padEnd(6)} ${truncate(
          t.brief,
          80
        )}`
      );
    }
  },

  cost(args) {
    const json = hasFlag(args, "--json");
    const days = Number(parseFlag(args, "--days", "30"));
    const db = openDb();
    const cutoff = new Date(Date.now() - days * 86400_000).toISOString();
    const byAgent = db
      .prepare(
        `SELECT agent,
                COUNT(*) AS n,
                SUM(COALESCE(tokens,0)) AS tok,
                SUM(COALESCE(duration_ms,0)) AS dur
         FROM tasks WHERE started_at >= ? GROUP BY agent ORDER BY tok DESC`
      )
      .all(cutoff);
    const byDay = db
      .prepare(
        `SELECT substr(started_at, 1, 10) AS day,
                COUNT(*) AS n,
                SUM(COALESCE(tokens,0)) AS tok
         FROM tasks WHERE started_at >= ? GROUP BY day ORDER BY day DESC`
      )
      .all(cutoff);
    const total = byAgent.reduce((a, r) => a + (r.tok || 0), 0);
    if (json) {
      process.stdout.write(
        JSON.stringify({ days, total_tokens: total, by_agent: byAgent, by_day: byDay }, null, 2)
      );
      return;
    }
    console.log(`Cost (last ${days} days)`);
    console.log(`  total tokens: ${fmtTokens(total)}  ≈ ${fmtCost(total)}`);
    console.log("  by agent:");
    for (const r of byAgent) {
      console.log(
        `    ${r.agent.padEnd(20)} ${String(r.n).padStart(4)} tasks  ${fmtTokens(
          r.tok
        ).padEnd(8)} ${fmtCost(r.tok)}`
      );
    }
    console.log("  by day:");
    for (const r of byDay.slice(0, 14)) {
      console.log(`    ${r.day}  ${String(r.n).padStart(3)} tasks  ${fmtTokens(r.tok)}`);
    }
  },

  sessions(args) {
    const json = hasFlag(args, "--json");
    const db = openDb();
    const rows = db
      .prepare(
        `SELECT s.*, (SELECT COUNT(*) FROM tasks t WHERE t.session_id = s.id) AS task_count
         FROM sessions s ORDER BY started_at DESC LIMIT 50`
      )
      .all();
    if (json) {
      process.stdout.write(JSON.stringify(rows, null, 2));
      return;
    }
    for (const r of rows) {
      console.log(
        `${fmtTs(r.started_at)}  ${r.id.slice(0, 12).padEnd(12)}  tasks=${r.task_count}  ${
          r.ended_at ? "ended " + fmtTs(r.ended_at) : "open"
        }`
      );
    }
  },

  feed(args) {
    const json = hasFlag(args, "--json");
    const session = parseFlag(args, "--session", null);
    const limit = Number(parseFlag(args, "--limit", "50"));
    const db = openDb();
    let rows;
    if (session) {
      rows = db
        .prepare(
          `SELECT id, ts, kind, agent, task_id, brief, report, text, tokens, duration_ms
           FROM events WHERE session_id = ? ORDER BY ts DESC LIMIT ?`
        )
        .all(session, limit);
    } else {
      rows = db
        .prepare(
          `SELECT id, ts, kind, agent, task_id, brief, report, text, tokens, duration_ms
           FROM events ORDER BY ts DESC LIMIT ?`
        )
        .all(limit);
    }
    if (json) {
      process.stdout.write(JSON.stringify(rows, null, 2));
      return;
    }
    for (const r of rows.reverse()) {
      const body = r.brief || r.report || r.text || "";
      console.log(
        `[${fmtTs(r.ts)}] ${r.kind.padEnd(10)} ${(r.agent || "-").padEnd(18)} ${truncate(
          body,
          120
        )}`
      );
    }
  },

  check(args) {
    const json = hasFlag(args, "--json");
    const limit = Number(parseFlag(args, "--limit", "8"));
    const query = args.join(" ").trim();
    if (!query) {
      console.error("workforce check <query>");
      console.error('  Run BEFORE spawning a worker. Returns past similar work + a "skip / proceed" hint.');
      process.exit(2);
    }
    const db = openDb();
    let rows;
    try {
      rows = db
        .prepare(
          `SELECT e.id, e.ts, e.kind, e.agent, e.task_id, e.brief, e.report,
                  snippet(events_fts, 1, '[', ']', '…', 12) AS hit_brief,
                  snippet(events_fts, 2, '[', ']', '…', 12) AS hit_report
           FROM events_fts JOIN events e ON e.id = events_fts.rowid
           WHERE events_fts MATCH ? AND e.kind IN ('spawn','report','user_prompt')
           ORDER BY e.ts DESC LIMIT ?`
        )
        .all(query, limit);
    } catch {
      const like = `%${query}%`;
      rows = db
        .prepare(
          `SELECT id, ts, kind, agent, task_id, brief, report,
                  brief AS hit_brief, report AS hit_report
           FROM events
           WHERE kind IN ('spawn','report','user_prompt')
             AND (brief LIKE ? OR report LIKE ? OR text LIKE ?)
           ORDER BY ts DESC LIMIT ?`
        )
        .all(like, like, like, limit);
    }
    const taskIds = new Set(rows.map((r) => r.task_id).filter(Boolean));
    const tasks = taskIds.size
      ? db.prepare(
          `SELECT id, agent, status, outcome, started_at, tokens
           FROM tasks WHERE id IN (${[...taskIds].map(() => "?").join(",")})`
        ).all(...taskIds)
      : [];
    let verdict = "PROCEED — no prior workforce activity matches.";
    if (taskIds.size >= 3) verdict = "STRONG OVERLAP — past work covers this. Reuse or extend, don't redo.";
    else if (taskIds.size >= 1) verdict = "MINOR OVERLAP — review past tasks before spawning.";
    if (json) {
      process.stdout.write(JSON.stringify({ query, verdict, matches: rows, tasks }, null, 2));
      return;
    }
    console.log(`workforce check "${query}"`);
    console.log(`Verdict: ${verdict}`);
    if (!rows.length) return;
    console.log("");
    console.log("Past activity:");
    for (const r of rows) {
      console.log(
        `  [${fmtTs(r.ts)}] ${r.kind.padEnd(8)} ${(r.agent || "-").padEnd(20)} ${truncate(
          r.hit_brief || r.hit_report,
          90
        )}`
      );
    }
    if (tasks.length) {
      console.log("");
      console.log("Related tasks:");
      for (const t of tasks) {
        console.log(
          `  ${t.id.slice(0, 10)}  ${t.agent.padEnd(20)} ${t.status}/${t.outcome || "-"}  ${fmtTokens(t.tokens)}`
        );
      }
    }
  },

  budget(args) {
    const json = hasFlag(args, "--json");
    const db = openDb();
    const today = new Date().toISOString().slice(0, 10);
    const row = db
      .prepare(
        `SELECT COUNT(*) AS n, COALESCE(SUM(tokens),0) AS tok
         FROM tasks WHERE substr(started_at,1,10) = ?`
      )
      .get(today);
    const daily = Number(process.env.WORKFORCE_BUDGET_DAILY || "5");
    const perTask = Number(process.env.WORKFORCE_BUDGET_PER_TASK || "1");
    const cost = (row.tok / 1_000_000) * COST_PER_MTOK;
    const used = daily > 0 ? cost / daily : 0;
    if (json) {
      process.stdout.write(
        JSON.stringify(
          { today, tasks: row.n, tokens: row.tok, cost, daily, perTask, used },
          null,
          2
        )
      );
      return;
    }
    console.log(`Budget — ${today}`);
    console.log(`  tasks: ${row.n}  tokens: ${fmtTokens(row.tok)}`);
    console.log(`  spent: ${fmtCost(row.tok)} / $${daily.toFixed(2)}  (${(used * 100).toFixed(0)}% used)`);
    if (used >= 1) console.log(`  ⚠ OVER daily budget`);
    else if (used >= 0.8) console.log(`  ⚠ Approaching daily budget`);
  },

  help() {
    console.log(`workforce — Planner exocortex CLI

USAGE
  workforce summary [--recent N] [--json]
  workforce last [N]
  workforce search <query> [--limit N] [--json]
  workforce check <query> [--limit N] [--json]    run BEFORE spawning to detect repeat work
  workforce agent <name> [--json]
  workforce cost [--days N] [--json]
  workforce budget [--json]                       today's spend vs WORKFORCE_BUDGET_DAILY
  workforce sessions [--json]
  workforce feed [--session ID] [--limit N] [--json]
  workforce help

ENV
  WORKFORCE_DB              absolute path to event DB
  WORKFORCE_PROJECT         project root (defaults to ${DEFAULT_PROJECT})
  WORKFORCE_COST_PER_MTOK   USD per million tokens (default 6.0)
  WORKFORCE_BUDGET_DAILY    daily budget in USD (default 5)
  WORKFORCE_BUDGET_PER_TASK per-task budget in USD (default 1)
`);
  },
};

function main() {
  const args = process.argv.slice(2);
  const cmd = args.shift() || "summary";
  const fn = COMMANDS[cmd] || COMMANDS.help;
  try {
    fn(args);
  } catch (e) {
    console.error("workforce: " + (e && e.message ? e.message : String(e)));
    process.exit(1);
  }
}

main();
