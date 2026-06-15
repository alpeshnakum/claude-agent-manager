import { NextRequest, NextResponse } from "next/server";
import { loadTask } from "@/lib/queries";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const project = new URL(req.url).searchParams.get("project") || undefined;
  try {
    const data = loadTask(params.id, project);
    if (!data.task) return NextResponse.json({ error: "not found" }, { status: 404 });
    return NextResponse.json(data);
  } catch (err) {
    return NextResponse.json(
      { error: String((err as Error).message || err) },
      { status: 500 }
    );
  }
}
