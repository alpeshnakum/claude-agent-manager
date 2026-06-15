import { NextRequest, NextResponse } from "next/server";
import { loadDashboard } from "@/lib/queries";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const project = new URL(req.url).searchParams.get("project") || undefined;
  try {
    const data = loadDashboard(project);
    return NextResponse.json(data);
  } catch (err) {
    return NextResponse.json(
      { error: String((err as Error).message || err) },
      { status: 500 }
    );
  }
}
