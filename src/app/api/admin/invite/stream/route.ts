import { getInviteSnapshot } from "@/lib/ambassadors";
import { isAdminUnlocked } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const TICK_MS = 2000;

/**
 * Flux temps réel (Server-Sent Events) : le compteur de comptes créés via le lien
 * d'invitation est poussé toutes les 2 secondes vers l'espace administrateur.
 */
export async function GET(request: Request) {
  if (!(await isAdminUnlocked())) {
    return new Response(JSON.stringify({ error: "Accès impossible" }), {
      status: 403,
      headers: { "Content-Type": "application/json" },
    });
  }
  const encoder = new TextEncoder();
  let timer: ReturnType<typeof setInterval> | null = null;
  let closed = false;

  const stop = () => {
    closed = true;
    if (timer) clearInterval(timer);
    timer = null;
  };

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const push = async () => {
        if (closed) return;
        try {
          const snapshot = await getInviteSnapshot();
          if (!closed) controller.enqueue(encoder.encode(`data: ${JSON.stringify(snapshot)}\n\n`));
        } catch {
          if (!closed) controller.enqueue(encoder.encode(": retry\n\n"));
        }
      };

      void push();
      timer = setInterval(() => void push(), TICK_MS);

      request.signal.addEventListener("abort", () => {
        stop();
        try {
          controller.close();
        } catch {
          // Flux déjà fermé.
        }
      });
    },
    cancel() {
      stop();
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
