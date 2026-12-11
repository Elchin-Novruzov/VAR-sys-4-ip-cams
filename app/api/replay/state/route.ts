import { NextResponse } from "next/server";
import { getCourt } from "@/lib/courts";
import { courtState } from "@/lib/replay-state";

export const dynamic = "force-dynamic";

/** GET /api/replay/state?court=<slug>
 *  Per camera: the index epoch, the recorded spans (ms since epoch) and the
 *  newest recorded moment, on the COURT clock (lib/replay-state.ts). Drives
 *  the replay timeline and tells the page when a camera starts or stops
 *  recording. Server-Timing `state` = the time spent here (a few ms with the
 *  index kept up to date in the background). */
export async function GET(req: Request) {
  const slug = new URL(req.url).searchParams.get("court") ?? "";
  const court = await getCourt(slug);
  if (!court) return NextResponse.json({ error: "unknown court" }, { status: 404 });
  const t0 = performance.now();
  const body = await courtState(court);
  return NextResponse.json(body, {
    headers: { "Cache-Control": "no-store", "Server-Timing": `state;dur=${(performance.now() - t0).toFixed(1)}` },
  });
}
