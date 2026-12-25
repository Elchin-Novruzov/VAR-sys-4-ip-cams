import { NextResponse } from "next/server";
import { clubMode } from "@/lib/club-mode";
import { getCamera } from "@/lib/courts";
import { immutableBytes } from "@/lib/http";
import { mediaRefused } from "@/lib/media-auth";
import { knownOffsets } from "@/lib/offsets";
import { RECORDING_NAME_RE } from "@/lib/recordings";
import { stillAt, thumbnail } from "@/lib/thumbs";

export const dynamic = "force-dynamic";

/** GET /api/replay/<camera>/thumb/<recording file>/<from>.jpg
 *  The keyframe of the segment seg/<file>/<from>-<to>.m4s as a small JPEG (~400 px wide, lib/thumbs.ts): the
 *  replay's preview while the bar is dragged or a jump downloads. Never the frame a call is judged on: it is the
 *  GOP's first frame, up to 1 s (detector camera) or 2 s (club camera) before the moment.
 *  Made in the background as the GOPs are recorded, else now (a request waits at most a few seconds). The same
 *  URL always gives the same picture, so the browser may keep it. 404 when there is none (thumbnails off, no such
 *  segment, not made in time), never kept, so a later ask can find it.
 *  Outside the Auth.js middleware (proxy.ts): the session check is the first thing here (lib/media-auth.ts).
 *
 *  Club mode also has thumb/at/<ms on the court clock>.jpg and thumb/at/now.jpg: the camera's picture at that moment,
 *  for the list a visitor outside the club chooses his cameras from (components/camera-choice.tsx). */
export async function GET(req: Request, ctx: { params: Promise<{ camera: string; file: string; key: string }> }) {
  const { camera, file, key } = await ctx.params;
  const refused = await mediaRefused(req, camera);
  if (refused) return refused;
  if (file === "at" && clubMode()) return still(camera, key, req.signal);
  // the frame number as the playlist writes it (no leading zeros), the file as MediaMTX names it, a court's camera
  const m = /^(0|[1-9]\d{0,5})\.jpg$/.exec(key);
  if (!m || !RECORDING_NAME_RE.test(file) || !(await getCamera(camera))) return none();
  const jpg = await thumbnail(camera, file, Number(m[1]), req.signal);
  return jpg ? immutableBytes(jpg, "image/jpeg") : none();
}

async function still(camera: string, key: string, signal: AbortSignal): Promise<Response> {
  const m = /^(?:now|(\d{13}))\.jpg$/.exec(key);
  if (!m || !(await getCamera(camera))) return none();
  const at = m[1] ? Number(m[1]) - ((await knownOffsets())?.[camera] ?? 0) : Date.now();
  const jpg = await stillAt(camera, at, signal);
  if (!jpg) return none();
  const res = immutableBytes(jpg, "image/jpeg");
  // (a moment's picture is the same for good, once that moment is recorded; the newest one is not)
  res.headers.set("Cache-Control", m[1] && at < Date.now() - 30_000 ? "private, max-age=3600" : "no-store");
  return res;
}

function none(): Response {
  return NextResponse.json({ error: "not found" }, { status: 404, headers: { "Cache-Control": "no-store" } });
}
