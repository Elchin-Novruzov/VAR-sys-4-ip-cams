import { NextResponse } from "next/server";
import { getCamera } from "@/lib/courts";
import { textResponse } from "@/lib/http";
import { MAX_READ_SPAN_MS, OVERLAY_CAM_RE, readSpan } from "@/lib/overlay";

export const dynamic = "force-dynamic";

/** GET /api/overlay/<camera>?from=<ms>&to=<ms>  (session, see proxy.ts; span at most 10 min)
 *  -> { static, chunks }: the camera's fixed drawing and the minutes overlapping the span, times on the
 *  camera's own clock (the page adds its Align offset). If-None-Match with the last ETag -> 304. */
export async function GET(req: Request, ctx: { params: Promise<{ camera: string }> }) {
  const { camera } = await ctx.params;
  if (!OVERLAY_CAM_RE.test(camera) || !(await getCamera(camera))) {
    return NextResponse.json({ error: "unknown camera" }, { status: 404 });
  }
  const sp = new URL(req.url).searchParams;
  const from = Number(sp.get("from"));
  const to = Number(sp.get("to"));
  if (!Number.isFinite(from) || !Number.isFinite(to) || !(to > from) || to - from > MAX_READ_SPAN_MS) {
    return NextResponse.json({ error: "from < to, at most 10 minutes apart" }, { status: 400 });
  }
  const { body, etag } = await readSpan(camera, from, to);
  // (a proxy that compresses may have added "-gzip" / "-zstd" to the tag it passed on)
  const tag = (v: string) => v.replace(/^W\//, "").replace(/"/g, "").replace(/-(gzip|zstd|br)$/, "");
  if (tag(req.headers.get("if-none-match") ?? "") === tag(etag)) {
    return new Response(null, { status: 304, headers: { ETag: etag, "Cache-Control": "no-store" } });
  }
  const res = textResponse(req, body, "application/json");
  res.headers.set("ETag", etag);
  return res;
}
