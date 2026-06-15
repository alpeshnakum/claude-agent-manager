import "server-only";
import { openDb } from "./db";

export interface AgentSummary {
  name: string;
  role_summary: string | null;
  status: "active" | "archived";
  hired_at: string | null;
  archived_at: string | null;
  tasks: number;
  tokens: number;
  last_active: string | null;
  in_progress: number;
}

export interface TaskListItem {
  id: string;
  session_id: string | null;
  agent: string;
  brief: string | null;
  report: string | null;
  status: "in_progress" | "done" | "failed";
  outcome: string | null;
  started_at: string;
  ended_at: string | null;
  tokens: number | null;
  duration_ms: number | null;
}

export interface FeedItem {
  id: number;
  ts: string;
  kind: string;
  agent: string | null;
  task_id: string | null;
  tool: string | null;
  brief: string | null;
  report: string | null;
  text: string | null;
  tokens: number | null;
  duration_ms: number | null;
}

export interface SessionSummary {
  id: string;
  project_root: string;
  started_at: string;
  ended_at: string | null;
  task_count: number;
  total_tokens: number;
}

export interface CostBucket {
  agent: string;
  n: number;
  tokens: number;
  duration_ms: number;
}

export interface DailyCost {
  day: string;
  n: number;
  tokens: number;
}

export interface DashboardData {
  agents: AgentSummary[];
  tasks: TaskListItem[];
  feed: FeedItem[];
  sessions: SessionSummary[];
  cost: {
    total_tokens: number;
    by_agent: CostBucket[];
    by_day: DailyCost[];
  };
  budget: {
    today_tokens: number;
    today_cost: number;
    daily_limit: number;
    per_task_limit: number;
    used_pct: number;        // 0..1
  };
  project: {
    root: string;
    db_path: string;
  };
  projects: { label: string; root: string; active: boolean }[];
  latest_event_id: number;
}

function withDb<T>(projectRoot: string | undefined, fn: (db: import("better-sqlite3").Database) => T): T {
  const db = openDb(projectRoot);
  try {
    return fn(db);
  } finally {
    db.close();
  }
}

export function loadDashboard(projectRoot?: string): DashboardData {
  return withDb(projectRoot, (db) => {
    const agents = db
      .prepare(
        `SELECT a.name,
                a.role_summary,
                a.status,
                a.hired_at,
                a.archived_at,
                COALESCE((SELECT COUNT(*) FROM tasks t WHERE t.agent = a.name), 0) AS tasks,
                COALESCE((SELECT SUM(tokens) FROM tasks t WHERE t.agent = a.name), 0) AS tokens,
                (SELECT MAX(started_at) FROM tasks t WHERE t.agent = a.name) AS last_active,
                COALESCE((SELECT COUNT(*) FROM tasks t WHERE t.agent = a.name AND t.status='in_progress'), 0) AS in_progress
         FROM agents a
         ORDER BY (a.status = 'archived') ASC, a.name ASC`
      )
      .all() as AgentSummary[];

    const tasks = db
      .prepare(
        `SELECT id, session_id, agent, brief, report, status, outcome, started_at, ended_at, tokens, duration_ms
         FROM tasks ORDER BY started_at DESC LIMIT 200`
      )
      .all() as TaskListItem[];

    const feed = db
      .prepare(
        `SELECT id, ts, kind, agent, task_id, tool, brief, report, text, tokens, duration_ms
         FROM events ORDER BY id DESC LIMIT 200`
      )
      .all() as FeedItem[];

    const sessions = db
      .prepare(
        `SELECT s.id, s.project_root, s.started_at, s.ended_at,
                COALESCE((SELECT COUNT(*) FROM tasks t WHERE t.session_id = s.id), 0) AS task_count,
                COALESCE((SELECT SUM(tokens) FROM tasks t WHERE t.session_id = s.id), 0) AS total_tokens
         FROM sessions s ORDER BY started_at DESC LIMIT 50`
      )
      .all() as SessionSummary[];

    const byAgent = db
      .prepare(
        `SELECT agent, COUNT(*) AS n,
                COALESCE(SUM(tokens),0) AS tokens,
                COALESCE(SUM(duration_ms),0) AS duration_ms
         FROM tasks GROUP BY agent ORDER BY tokens DESC`
      )
      .all() as CostBucket[];

    const byDay = db
      .prepare(
        `SELECT substr(started_at, 1, 10) AS day,
                COUNT(*) AS n,
                COALESCE(SUM(tokens),0) AS tokens
         FROM tasks GROUP BY day ORDER BY day DESC LIMIT 30`
      )
      .all() as DailyCost[];

    const total = byAgent.reduce((a, r) => a + (r.tokens || 0), 0);

    // today's spend
    const today = new Date().toISOString().slice(0, 10);
    const todayRow = db
      .prepare(
        `SELECT COALESCE(SUM(tokens),0) AS tok
         FROM tasks WHERE substr(started_at,1,10) = ?`
      )
      .get(today) as { tok: number };
    const costPerMtok = Number(process.env.WORKFORCE_COST_PER_MTOK || "6.0");
    const todayCost = (todayRow.tok / 1_000_000) * costPerMtok;
    const dailyLimit = Number(process.env.WORKFORCE_BUDGET_DAILY || "5");
    const perTaskLimit = Number(process.env.WORKFORCE_BUDGET_PER_TASK || "1");
    const usedPct = dailyLimit > 0 ? Math.min(2, todayCost / dailyLimit) : 0;

    const latest_event_id =
      (db.prepare("SELECT COALESCE(MAX(id),0) AS m FROM events").get() as { m: number }).m;

    const dbPath = (db.prepare("PRAGMA database_list").all() as { file: string }[])[0]?.file ?? "";

    const activeRoot = projectRoot || process.env.WORKFORCE_PROJECT || "/Users/alpesh/Desktop/tution";

    return {
      agents,
      tasks,
      feed: feed.reverse(),
      sessions,
      cost: { total_tokens: total, by_agent: byAgent, by_day: byDay },
      budget: {
        today_tokens: todayRow.tok,
        today_cost: todayCost,
        daily_limit: dailyLimit,
        per_task_limit: perTaskLimit,
        used_pct: usedPct,
      },
      project: {
        root: activeRoot,
        db_path: dbPath,
      },
      projects: listProjects(activeRoot),
      latest_event_id,
    };
  });
}

function listProjects(activeRoot: string): { label: string; root: string; active: boolean }[] {
  const env = process.env.WORKFORCE_PROJECTS;
  const items: { label: string; root: string }[] = [];
  if (env) {
    for (const part of env.split(",")) {
      const s = part.trim();
      if (!s) continue;
      const eq = s.indexOf("=");
      if (eq > 0) {
        items.push({ label: s.slice(0, eq).trim(), root: s.slice(eq + 1).trim() });
      } else {
        items.push({ label: s.split("/").filter(Boolean).pop() || s, root: s });
      }
    }
  }
  // always include the active root, even if env list is empty/missing it
  if (!items.some((it) => it.root === activeRoot)) {
    items.unshift({
      label: activeRoot.split("/").filter(Boolean).pop() || activeRoot,
      root: activeRoot,
    });
  }
  return items.map((it) => ({ ...it, active: it.root === activeRoot }));
}

export function loadEventsSince(afterId: number, projectRoot?: string): FeedItem[] {
  return withDb(projectRoot, (db) =>
    db
      .prepare(
        `SELECT id, ts, kind, agent, task_id, tool, brief, report, text, tokens, duration_ms
         FROM events WHERE id > ? ORDER BY id ASC LIMIT 200`
      )
      .all(afterId) as FeedItem[]
  );
}

export function searchEvents(query: string, limit = 50, projectRoot?: string) {
  return withDb(projectRoot, (db) => {
    try {
      return db
        .prepare(
          `SELECT e.id, e.ts, e.kind, e.agent, e.task_id, e.tokens, e.duration_ms,
                  snippet(events_fts, 0, '<mark>', '</mark>', '…', 12) AS hit_text,
                  snippet(events_fts, 1, '<mark>', '</mark>', '…', 12) AS hit_brief,
                  snippet(events_fts, 2, '<mark>', '</mark>', '…', 12) AS hit_report
           FROM events_fts JOIN events e ON e.id = events_fts.rowid
           WHERE events_fts MATCH ?
           ORDER BY e.ts DESC LIMIT ?`
        )
        .all(query, limit);
    } catch {
      const like = `%${query}%`;
      return db
        .prepare(
          `SELECT id, ts, kind, agent, task_id, tokens, duration_ms,
                  text AS hit_text, brief AS hit_brief, report AS hit_report
           FROM events
           WHERE text LIKE ? OR brief LIKE ? OR report LIKE ?
           ORDER BY ts DESC LIMIT ?`
        )
        .all(like, like, like, limit);
    }
  });
}

export function loadTask(taskId: string, projectRoot?: string) {
  return withDb(projectRoot, (db) => {
    const task = db.prepare(`SELECT * FROM tasks WHERE id = ?`).get(taskId) as TaskListItem | undefined;
    const events = db
      .prepare(
        `SELECT id, ts, kind, agent, tool, brief, report, text, tokens, duration_ms
         FROM events WHERE task_id = ? ORDER BY id ASC`
      )
      .all(taskId) as FeedItem[];
    return { task, events };
  });
}
