import path from "node:path";
import fs from "node:fs";
import Database from "better-sqlite3";

// Resolve which event DB to open. Precedence:
//   1. $WORKFORCE_DB env var (absolute path)
//   2. $WORKFORCE_PROJECT env var + "/.agent-events.db"
//   3. default project = /Users/alpesh/Desktop/tution/.agent-events.db
const DEFAULT_PROJECT = "/Users/alpesh/Desktop/tution";

export function resolveDbPath(projectRoot?: string): string {
  if (process.env.WORKFORCE_DB) return process.env.WORKFORCE_DB;
  const root =
    projectRoot ||
    process.env.WORKFORCE_PROJECT ||
    DEFAULT_PROJECT;
  return path.join(root, ".agent-events.db");
}

export function openDb(projectRoot?: string): Database.Database {
  const file = resolveDbPath(projectRoot);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file);
  db.pragma("journal_mode = WAL");
  db.pragma("synchronous = NORMAL");
  db.pragma("foreign_keys = ON");
  ensureSchema(db);
  return db;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS sessions (
  id            TEXT PRIMARY KEY,
  project_root  TEXT NOT NULL,
  started_at    TEXT NOT NULL,
  ended_at      TEXT,
  cwd           TEXT,
  source        TEXT
);

CREATE TABLE IF NOT EXISTS events (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id    TEXT,
  ts            TEXT NOT NULL,
  kind          TEXT NOT NULL,
  agent         TEXT,
  task_id       TEXT,
  tool          TEXT,
  brief         TEXT,
  report        TEXT,
  text          TEXT,
  tokens        INTEGER,
  duration_ms   INTEGER,
  meta_json     TEXT
);
CREATE INDEX IF NOT EXISTS idx_events_session ON events(session_id);
CREATE INDEX IF NOT EXISTS idx_events_ts ON events(ts);
CREATE INDEX IF NOT EXISTS idx_events_kind ON events(kind);
CREATE INDEX IF NOT EXISTS idx_events_agent ON events(agent);
CREATE INDEX IF NOT EXISTS idx_events_task ON events(task_id);

CREATE TABLE IF NOT EXISTS tasks (
  id            TEXT PRIMARY KEY,
  session_id    TEXT,
  agent         TEXT NOT NULL,
  brief         TEXT,
  report        TEXT,
  status        TEXT NOT NULL DEFAULT 'in_progress',
  started_at    TEXT NOT NULL,
  ended_at      TEXT,
  tokens        INTEGER,
  duration_ms   INTEGER,
  outcome       TEXT
);
CREATE INDEX IF NOT EXISTS idx_tasks_agent ON tasks(agent);
CREATE INDEX IF NOT EXISTS idx_tasks_session ON tasks(session_id);
CREATE INDEX IF NOT EXISTS idx_tasks_started ON tasks(started_at);

CREATE TABLE IF NOT EXISTS agents (
  name          TEXT PRIMARY KEY,
  role_summary  TEXT,
  status        TEXT NOT NULL DEFAULT 'active',
  hired_at      TEXT,
  archived_at   TEXT,
  file_path     TEXT
);

CREATE VIRTUAL TABLE IF NOT EXISTS events_fts USING fts5(
  text, brief, report, agent, kind,
  content='events', content_rowid='id'
);

CREATE TRIGGER IF NOT EXISTS events_ai AFTER INSERT ON events BEGIN
  INSERT INTO events_fts(rowid, text, brief, report, agent, kind)
  VALUES (new.id,
          COALESCE(new.text, ''),
          COALESCE(new.brief, ''),
          COALESCE(new.report, ''),
          COALESCE(new.agent, ''),
          COALESCE(new.kind, ''));
END;
CREATE TRIGGER IF NOT EXISTS events_ad AFTER DELETE ON events BEGIN
  INSERT INTO events_fts(events_fts, rowid, text, brief, report, agent, kind)
  VALUES('delete', old.id,
          COALESCE(old.text, ''),
          COALESCE(old.brief, ''),
          COALESCE(old.report, ''),
          COALESCE(old.agent, ''),
          COALESCE(old.kind, ''));
END;
CREATE TRIGGER IF NOT EXISTS events_au AFTER UPDATE ON events BEGIN
  INSERT INTO events_fts(events_fts, rowid, text, brief, report, agent, kind)
  VALUES('delete', old.id,
          COALESCE(old.text, ''),
          COALESCE(old.brief, ''),
          COALESCE(old.report, ''),
          COALESCE(old.agent, ''),
          COALESCE(old.kind, ''));
  INSERT INTO events_fts(rowid, text, brief, report, agent, kind)
  VALUES (new.id,
          COALESCE(new.text, ''),
          COALESCE(new.brief, ''),
          COALESCE(new.report, ''),
          COALESCE(new.agent, ''),
          COALESCE(new.kind, ''));
END;
`;

function ensureSchema(db: Database.Database) {
  db.exec(SCHEMA);
}

export type EventKind =
  | "user_prompt"
  | "spawn"
  | "report"
  | "stop"
  | "session_start"
  | "session_end"
  | "tool_use"
  | "hire"
  | "fire"
  | "note";

export interface EventRow {
  id: number;
  session_id: string | null;
  ts: string;
  kind: EventKind;
  agent: string | null;
  task_id: string | null;
  tool: string | null;
  brief: string | null;
  report: string | null;
  text: string | null;
  tokens: number | null;
  duration_ms: number | null;
  meta_json: string | null;
}

export interface TaskRow {
  id: string;
  session_id: string | null;
  agent: string;
  brief: string | null;
  report: string | null;
  status: "in_progress" | "done" | "failed";
  started_at: string;
  ended_at: string | null;
  tokens: number | null;
  duration_ms: number | null;
  outcome: string | null;
}

export interface AgentRow {
  name: string;
  role_summary: string | null;
  status: "active" | "archived";
  hired_at: string | null;
  archived_at: string | null;
  file_path: string | null;
}

export interface SessionRow {
  id: string;
  project_root: string;
  started_at: string;
  ended_at: string | null;
  cwd: string | null;
  source: string | null;
}
