import { NextResponse } from "next/server";
import { agentAuthorized } from "@/lib/drawn";
import { OVERLAY_CAM_RE, readUpload, saveChunk } from "@/lib/overlay";

export const dynamic = "force-dynamic";

/** PUT /api/overlay/agent/<camera>/chunk/<minuteStartMs>  (the court PC, Bearer token; public in
 *  proxy.ts): one minute of moving drawings -- people boxes, the ball, bounces / shots / calls, the
 *  analytics card -- on the camera's own recording clock. The PC re-sends the whole minute as it grows;
 *  each PUT replaces it. minuteStartMs = floor(t / 60000) * 60000. Format: lib/overlay.ts, HANDOVER §4. */
export async function PUT(req: Request, ctx: { params: Promise<{ camera: string; minute: string }> }) {
  if (!agentAuthorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { camera, minute } = await ctx.params;
  if (!OVERLAY_CAM_RE.test(camera)) return NextResponse.json({ error: "bad camera" }, { status: 400 });
  if (!/^\d{1,15}$/.test(minute)) return NextResponse.json({ error: "bad minute" }, { status: 400 });
  const up = await readUpload(req);
  if ("error" in up) return NextResponse.json({ error: up.error }, { status: up.status });
  const r = await saveChunk(camera, Number(minute), up.json);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ ok: true, bytes: r.bytes });
}
