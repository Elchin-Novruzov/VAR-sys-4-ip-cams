import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { camsCookie, chosenCameras } from "@/lib/chosen-cameras";
import { getCourt, liveCameras } from "@/lib/courts";
import { fromOutside } from "@/lib/entrance";
import { knownOffsets } from "@/lib/offsets";
import type { CameraConfig, CourtConfig } from "@/lib/types";

export const dynamic = "force-dynamic";

/** GET /api/live/cameras?court=<slug> -> { cameras: [path, ...], names: { path: label }, offsets?: { path: ms } }
 *  The cameras the live page should show right now, and the court's Align offsets (lib/offsets.ts; a camera
 *  without one is 0). No `offsets` while none were read yet (the server just started and the database has not
 *  answered within 300 ms): the page keeps the ones it has. The page asks every 6 s, so the detector PC's
 *  high-speed cameras join (and leave) an open page by themselves when a run starts or stops, and a new Align
 *  reaches it within seconds. `names`: the line cameras' (lib/glass.ts): the court PC says at which glass each stands some
 *  seconds after it began to send. The page used to get the offsets from /api/replay/state every 30 s, which also
 *  brought six replay indexes up to date for six numbers.
 *
 *  A visitor outside the club (lib/entrance.ts) gets the cameras he has chosen (`&cams=`, else as the page works it
 *  out, lib/chosen-cameras.ts) while they are live, and beside them `all`: every camera he may choose now. */
export async function GET(req: Request) {
  const query = new URL(req.url).searchParams;
  const slug = query.get("court") ?? "";
  const [court, offsets] = await Promise.all([getCourt(slug), knownOffsets()]);
  if (!court) return NextResponse.json({ error: "unknown court" }, { status: 404 });
  const live = await liveCameras(court);
  const outside = fromOutside(req.headers);
  const shown = outside ? chosenCameras(live, query.get("cams"), (await cookies()).get(camsCookie(slug))?.value) : live;
  const body: { cameras: string[]; names: Record<string, string>; all?: CameraConfig[]; offsets?: Record<string, number> } = {
    cameras: shown.map((c) => c.path),
    names: Object.fromEntries(shown.filter((c) => c.group === "detector").map((c) => [c.path, c.label])),
  };
  if (outside) body.all = live;
  if (offsets) body.offsets = courtOffsets(court, offsets);
  return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
}

/** This court's cameras' offsets only. */
function courtOffsets(court: CourtConfig, all: Record<string, number>): Record<string, number> {
  return Object.fromEntries(court.cameras.filter((c) => typeof all[c.path] === "number").map((c) => [c.path, all[c.path]]));
}
