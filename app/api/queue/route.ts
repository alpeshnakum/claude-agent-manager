import { NextRequest, NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DEFAULT_PROJECT = "/Users/alpesh/Desktop/tution";

// POST /api/queue { prompt: string }
// Writes one JSONL line to <project>/.claude/.workforce-queue.jsonl. The Claude Code
// SessionStart hook ingests the queue and injects it into the Planner as
// additionalContext, then moves it to .workforce-queue.processed.jsonl.
export async function POST(req: NextRequest) {
  const project = new URL(req.url).searchParams.get("project") || DEFAULT_PROJECT;
  let body: any = {};
  try {
    body = await req.json();
  } catch {}
  const prompt = String(body?.prompt || "").trim();
  if (!prompt) return NextResponse.json({ error: "prompt required" }, { status: 400 });
  const dir = path.join(project, ".claude");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, ".workforce-queue.jsonl");
  const entry = {
    ts: new Date().toISOString(),
    prompt,
    source: "dashboard",
  };
  try {
    fs.appendFileSync(file, JSON.stringify(entry) + "\n", "utf8");
  } catch (e) {
    return NextResponse.json(
      { error: "write failed: " + String((e as Error).message) },
      { status: 500 }
    );
  }
  return NextResponse.json({ ok: true, file });
}

// GET /api/queue → list pending prompts
export async function GET(req: NextRequest) {
  const project = new URL(req.url).searchParams.get("project") || DEFAULT_PROJECT;
  const file = path.join(project, ".claude/.workforce-queue.jsonl");
  if (!fs.existsSync(file)) return NextResponse.json({ items: [] });
  try {
    const lines = fs.readFileSync(file, "utf8").trim().split("\n").filter(Boolean);
    const items = lines.map((l) => {
      try { return JSON.parse(l); } catch { return { ts: null, prompt: l }; }
    });
    return NextResponse.json({ items });
  } catch (e) {
    return NextResponse.json({ items: [], error: String((e as Error).message) });
  }
}

// DELETE /api/queue → clear queue (the SessionStart hook does this too)
export async function DELETE(req: NextRequest) {
  const project = new URL(req.url).searchParams.get("project") || DEFAULT_PROJECT;
  const file = path.join(project, ".claude/.workforce-queue.jsonl");
  try {
    if (fs.existsSync(file)) fs.unlinkSync(file);
  } catch {}
  return NextResponse.json({ ok: true });
}
