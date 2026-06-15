import { NextRequest, NextResponse } from "next/server";
import { loadEventsSince } from "@/lib/queries";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const since = Number(url.searchParams.get("since") || "0");
  const project = url.searchParams.get("project") || undefined;
  try {
    const events = loadEventsSince(since, project);
    return NextResponse.json({ events });
  } catch (err) {
    return NextResponse.json(
      { error: String((err as Error).message || err) },
      { status: 500 }
    );
  }
}
