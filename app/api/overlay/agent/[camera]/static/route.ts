import { NextResponse } from "next/server";
import { agentAuthorized } from "@/lib/drawn";
import { OVERLAY_CAM_RE, readUpload, saveStatic } from "@/lib/overlay";

export const dynamic = "force-dynamic";

/** PUT /api/overlay/agent/<camera>/static  (the court PC, Bearer = PUBLISH_PASS or DRAWN_AGENT_TOKEN;
 *  public in proxy.ts): the camera's fixed drawing -- court lines, the wall, the box -- replacing the last
 *  one. JSON (Content-Encoding: gzip accepted), at most 4 MB. Format: lib/overlay.ts, HANDOVER §4. */
export async function PUT(req: Request, ctx: { params: Promise<{ camera: string }> }) {
  if (!agentAuthorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { camera } = await ctx.params;
  if (!OVERLAY_CAM_RE.test(camera)) return NextResponse.json({ error: "bad camera" }, { status: 400 });
  const up = await readUpload(req);
  if ("error" in up) return NextResponse.json({ error: up.error }, { status: up.status });
  const r = await saveStatic(camera, up.json);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ ok: true, bytes: r.bytes });
}
