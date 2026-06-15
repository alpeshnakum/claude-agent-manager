import { NextRequest } from "next/server";
import { loadEventsSince } from "@/lib/queries";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Server-Sent Events stream. Polls the SQLite DB every 1.5s for new event rows and
// emits each as `event: feed` with the row as JSON data. Heartbeat every 15s keeps
// proxies from closing the connection.
export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const sinceParam = url.searchParams.get("since");
  let lastId = sinceParam ? Number(sinceParam) : 0;
  const projectRoot = url.searchParams.get("project") || undefined;

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      let closed = false;
      const safeEnqueue = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          closed = true;
        }
      };

      // Tell the client what id we're starting from.
      safeEnqueue(`event: hello\ndata: ${JSON.stringify({ since: lastId })}\n\n`);

      const tick = () => {
        if (closed) return;
        try {
          const rows = loadEventsSince(lastId, projectRoot);
          for (const r of rows) {
            safeEnqueue(`event: feed\ndata: ${JSON.stringify(r)}\n\n`);
            if (r.id > lastId) lastId = r.id;
          }
        } catch (err) {
          safeEnqueue(
            `event: error\ndata: ${JSON.stringify({ message: String((err as Error).message || err) })}\n\n`
          );
        }
      };

      const pollInterval = setInterval(tick, 1500);
      const heartbeatInterval = setInterval(() => {
        safeEnqueue(`: heartbeat ${Date.now()}\n\n`);
      }, 15000);

      // Initial tick to flush any pending rows now.
      tick();

      req.signal.addEventListener("abort", () => {
        closed = true;
        clearInterval(pollInterval);
        clearInterval(heartbeatInterval);
        try { controller.close(); } catch {}
      });
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
