import { NextResponse } from "next/server";
import { getCourt, liveCameras } from "@/lib/courts";
import { knownOffsets } from "@/lib/offsets";
import type { CourtConfig } from "@/lib/types";

export const dynamic = "force-dynamic";

/** GET /api/live/cameras?court=<slug> -> { cameras: [path, ...], offsets?: { path: ms } }
 *  The cameras the live page should show right now, and the court's Align offsets (lib/offsets.ts; a camera
 *  without one is 0). No `offsets` while none were read yet (the server just started and the database has not
 *  answered within 300 ms): the page keeps the ones it has. The page asks every 6 s, so the detector PC's
 *  high-speed cameras join (and leave) an open page by themselves when a run starts or stops, and a new Align
 *  reaches it within seconds. The page used to get the offsets from /api/replay/state every 30 s, which also
 *  brought six replay indexes up to date for six numbers. */
export async function GET(req: Request) {
  const slug = new URL(req.url).searchParams.get("court") ?? "";
  const [court, offsets] = await Promise.all([getCourt(slug), knownOffsets()]);
  if (!court) return NextResponse.json({ error: "unknown court" }, { status: 404 });
  const cameras = (await liveCameras(court)).map((c) => c.path);
  const body: { cameras: string[]; offsets?: Record<string, number> } = { cameras };
  if (offsets) body.offsets = courtOffsets(court, offsets);
  return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
}

/** This court's cameras' offsets only. */
function courtOffsets(court: CourtConfig, all: Record<string, number>): Record<string, number> {
  return Object.fromEntries(court.cameras.filter((c) => typeof all[c.path] === "number").map((c) => [c.path, all[c.path]]));
}
