import { getLive } from "@/lib/store";
import { checkSession, guard } from "@/lib/guard";
import { COOKIE, verifySession } from "@/lib/auth";
import { cookies } from "next/headers";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const STREAM_MS = 50_000; // close before Vercel's limit; EventSource reconnects by itself
const TICK_MS = 1_000;
const RECHECK_MS = 10_000; // a ban also ends an open stream within this time

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => { clearTimeout(t); resolve(); }, { once: true });
  });

/** Server-Sent Events: pushes the latest live price once a second. */
export async function GET(req: Request) {
  const g = await guard("viewer");
  if (g instanceof Response) return g;
  const session = await verifySession((await cookies()).get(COOKIE)?.value); // valid: guard just passed
  const enc = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(ctrl) {
      const send = (s: string) => ctrl.enqueue(enc.encode(s));
      const end = Date.now() + STREAM_MS;
      send("retry: 1000\n\n");
      try {
        let recheck = Date.now() + RECHECK_MS;
        while (Date.now() < end && !req.signal.aborted) {
          if (Date.now() >= recheck) {
            recheck = Date.now() + RECHECK_MS;
            const still = session ? await checkSession(session).catch(() => null) : null;
            if (!still) break; // logged out / revoked / deactivated: close; the reconnect then gets 401
          }
          try {
            const live = await getLive();
            // sent every tick (even if unchanged) so the page sees age_sec grow when the bot stops
            send(live ? `data: ${JSON.stringify(live)}\n\n` : ": no live data yet\n\n");
          } catch {
            send(`event: oops\ndata: {"error":"database error"}\n\n`);
          }
          await sleep(TICK_MS, req.signal);
        }
      } finally {
        try { ctrl.close(); } catch { /* client already gone */ }
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
