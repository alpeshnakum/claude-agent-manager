import { NextRequest, NextResponse } from "next/server";
import { searchEvents } from "@/lib/queries";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const q = (url.searchParams.get("q") || "").trim();
  const limit = Math.min(Number(url.searchParams.get("limit") || "50"), 200);
  const project = url.searchParams.get("project") || undefined;
  if (!q) return NextResponse.json({ results: [] });
  try {
    const results = searchEvents(q, limit, project);
    return NextResponse.json({ results });
  } catch (err) {
    return NextResponse.json(
      { error: String((err as Error).message || err) },
      { status: 500 }
    );
  }
}
