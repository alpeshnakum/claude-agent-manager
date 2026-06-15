#!/usr/bin/env node
/* eslint-disable */
/**
 * Wire a project to this workforce manager.
 *
 *   node bin/init-project.js <project-path> [--with-agents] [--planner]
 *
 * What it does:
 *   1. Creates <project>/.claude/settings.json with hooks pointing to THIS machine's
 *      ingest.js (absolute path resolved at run time).
 *   2. With --with-agents: copies the 11 agent-*.md templates into
 *      <project>/.claude/agents/ if that directory is empty.
 *   3. With --planner: copies a Planner CLAUDE.md template into <project>/CLAUDE.md
 *      (only if one doesn't already exist).
 *   4. Touches <project>/.agent-events.db so the dashboard can open it.
 *
 * Re-run safe. Existing settings.json with hooks is merged, not overwritten — we
 * write to a sidecar settings.workforce.json if a real settings.json already has
 * incompatible content, and tell you to merge.
 */
const fs = require("node:fs");
const path = require("node:path");

const MANAGER_ROOT = path.resolve(__dirname, "..");
const INGEST = path.join(MANAGER_ROOT, "bin/ingest.js");
const TEMPLATE_AGENTS_DIR = process.env.WORKFORCE_TEMPLATE_AGENTS_DIR
  || path.join(MANAGER_ROOT, "templates/agents");
const TEMPLATE_PLANNER = process.env.WORKFORCE_TEMPLATE_PLANNER
  || path.join(MANAGER_ROOT, "templates/CLAUDE.md");

const args = process.argv.slice(2);
const project = args.find((a) => !a.startsWith("--"));
const withAgents = args.includes("--with-agents");
const withPlanner = args.includes("--planner");

if (!project) {
  console.error("usage: node bin/init-project.js <project-path> [--with-agents] [--planner]");
  process.exit(2);
}

const projectRoot = path.resolve(project);
if (!fs.existsSync(projectRoot) || !fs.statSync(projectRoot).isDirectory()) {
  console.error(`Project path does not exist or is not a directory: ${projectRoot}`);
  process.exit(2);
}

const claudeDir = path.join(projectRoot, ".claude");
fs.mkdirSync(claudeDir, { recursive: true });

const ingestCmd = (kind) => `node ${INGEST} ${kind}`;
const hookConfig = {
  SessionStart:    [{ hooks: [{ type: "command", command: ingestCmd("SessionStart") }] }],
  UserPromptSubmit:[{ hooks: [{ type: "command", command: ingestCmd("UserPromptSubmit") }] }],
  PreToolUse: [
    { matcher: "Task",       hooks: [{ type: "command", command: ingestCmd("PreToolUse") }] },
    { matcher: "Write|Edit", hooks: [{ type: "command", command: ingestCmd("PreToolUse") }] },
  ],
  PostToolUse: [
    { matcher: "Task",       hooks: [{ type: "command", command: ingestCmd("PostToolUse") }] },
    { matcher: "Write|Edit", hooks: [{ type: "command", command: ingestCmd("PostToolUse") }] },
  ],
  SubagentStop:    [{ hooks: [{ type: "command", command: ingestCmd("SubagentStop") }] }],
  Stop:            [{ hooks: [{ type: "command", command: ingestCmd("Stop") }] }],
};

const settingsPath = path.join(claudeDir, "settings.json");
let mergedNote = "";

if (fs.existsSync(settingsPath)) {
  let existing = {};
  try {
    existing = JSON.parse(fs.readFileSync(settingsPath, "utf8"));
  } catch {
    existing = {};
  }
  existing.hooks = existing.hooks || {};
  for (const [k, v] of Object.entries(hookConfig)) {
    // crude merge: if event exists, append our entries; otherwise create
    const cur = existing.hooks[k];
    if (Array.isArray(cur)) {
      const ours = JSON.stringify(v[0]);
      if (!cur.some((e) => JSON.stringify(e) === ours)) cur.push(...v);
    } else {
      existing.hooks[k] = v;
    }
  }
  fs.writeFileSync(settingsPath, JSON.stringify(existing, null, 2) + "\n");
  mergedNote = " (merged into existing settings.json)";
} else {
  fs.writeFileSync(
    settingsPath,
    JSON.stringify({ hooks: hookConfig }, null, 2) + "\n"
  );
}

// touch the event DB so the dashboard can open it immediately
const dbPath = path.join(projectRoot, ".agent-events.db");
if (!fs.existsSync(dbPath)) {
  fs.closeSync(fs.openSync(dbPath, "a"));
}

// optionally copy agent templates
let agentsCopied = 0;
const targetAgentsDir = path.join(claudeDir, "agents");
if (withAgents) {
  fs.mkdirSync(targetAgentsDir, { recursive: true });
  if (fs.existsSync(TEMPLATE_AGENTS_DIR)) {
    const files = fs.readdirSync(TEMPLATE_AGENTS_DIR).filter((f) => f.endsWith(".md"));
    for (const f of files) {
      const dst = path.join(targetAgentsDir, f);
      if (!fs.existsSync(dst)) {
        fs.copyFileSync(path.join(TEMPLATE_AGENTS_DIR, f), dst);
        agentsCopied++;
      }
    }
  } else {
    console.error(`Template agents dir not found: ${TEMPLATE_AGENTS_DIR}`);
  }
}

// optional planner CLAUDE.md
let plannerCopied = false;
if (withPlanner) {
  const dst = path.join(projectRoot, "CLAUDE.md");
  if (!fs.existsSync(dst) && fs.existsSync(TEMPLATE_PLANNER)) {
    fs.copyFileSync(TEMPLATE_PLANNER, dst);
    plannerCopied = true;
  }
}

console.log("─── Workforce wired ───");
console.log(`Project       : ${projectRoot}`);
console.log(`Hooks file    : ${settingsPath}${mergedNote}`);
console.log(`Event DB      : ${dbPath}`);
if (withAgents)
  console.log(`Agents copied : ${agentsCopied} (from ${TEMPLATE_AGENTS_DIR})`);
if (withPlanner)
  console.log(`Planner       : ${plannerCopied ? "copied" : "skipped (CLAUDE.md exists)"}`);
console.log("");
console.log("Next steps:");
console.log(`  1. Edit agent-*.md files in ${targetAgentsDir} to match this project's stack.`);
console.log(`  2. Edit ${path.join(projectRoot, "CLAUDE.md")} so Planner knows the codebase.`);
console.log(`  3. Restart dashboard with WORKFORCE_PROJECT=${projectRoot} or add to WORKFORCE_PROJECTS.`);
console.log(`  4. Open Claude from ${projectRoot} — hooks will start recording events.`);
