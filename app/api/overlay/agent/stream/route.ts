import { NextResponse } from "next/server";
import { agentAuthorized } from "@/lib/drawn";
import { pathReadyTime } from "@/lib/mediamtx";
import { OVERLAY_CAM_RE } from "@/lib/overlay";

export const dynamic = "force-dynamic";

/** GET /api/overlay/agent/stream?path=<camera>  (the court PC, Bearer token; public in proxy.ts)
 *  -> { serverNow, readyTime }: this server's clock and when the path's current publisher became ready
 *  in MediaMTX (ms; null = nobody publishes it). The PC uses the pair to estimate how late its stream
 *  reaches the recording clock, so the times it uploads match the recorded frames. */
export async function GET(req: Request) {
  if (!agentAuthorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const camera = new URL(req.url).searchParams.get("path") ?? "";
  if (!OVERLAY_CAM_RE.test(camera)) return NextResponse.json({ error: "bad path" }, { status: 400 });
  const readyTime = await pathReadyTime(camera);
  return NextResponse.json({ serverNow: Date.now(), readyTime }, { headers: { "Cache-Control": "no-store" } });
}
