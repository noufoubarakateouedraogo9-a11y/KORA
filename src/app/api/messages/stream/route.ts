import { and, asc, eq, or } from "drizzle-orm";
import { db } from "@/db";
import { messages } from "@/db/schema";
import { getCurrentUser } from "@/lib/security";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const user = await getCurrentUser();
  const peerId = new URL(request.url).searchParams.get("peerId");
  if (!user || !peerId) return new Response("Unauthorized", { status: 401 });
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(peerId)) {
    return new Response("Invalid peer", { status: 400 });
  }

  const encoder = new TextEncoder();
  let timer: ReturnType<typeof setInterval> | null = null;
  let closed = false;
  const stream = new ReadableStream({
    start(controller) {
      const send = async () => {
        try {
          const rows = await db.select().from(messages).where(or(
            and(eq(messages.senderId, user.id), eq(messages.receiverId, peerId)),
            and(eq(messages.senderId, peerId), eq(messages.receiverId, user.id)),
          )).orderBy(asc(messages.createdAt)).limit(200);
          if (!closed) {
            controller.enqueue(encoder.encode(`data: ${JSON.stringify(rows.map((row) => ({ ...row, createdAt: (row.createdAt ?? new Date()).toISOString() })))}\n\n`));
          }
        } catch {
          if (!closed) controller.enqueue(encoder.encode(": heartbeat\n\n"));
        }
      };
      void send();
      timer = setInterval(send, 2200);
      request.signal.addEventListener("abort", () => {
        closed = true;
        if (timer) clearInterval(timer);
        try { controller.close(); } catch { /* déjà fermé */ }
      });
    },
    cancel() {
      closed = true;
      if (timer) clearInterval(timer);
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
