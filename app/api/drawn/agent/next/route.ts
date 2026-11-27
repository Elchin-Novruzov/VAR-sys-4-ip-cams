import { NextResponse } from "next/server";
import { agentAuthorized, nextRequest } from "@/lib/drawn";

export const dynamic = "force-dynamic";

/** GET /api/drawn/agent/next?court=<slug>  (the detector PC, Bearer = PUBLISH_PASS; public in proxy.ts):
 *  the oldest request waiting to be drawn, or nothing. Also its heartbeat ("court PC online"). */
export async function GET(req: Request) {
  if (!agentAuthorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const court = new URL(req.url).searchParams.get("court") ?? "";
  if (!/^[a-z0-9][a-z0-9_-]{0,23}$/.test(court)) return NextResponse.json({ error: "bad court" }, { status: 400 });
  const r = nextRequest(court);
  return NextResponse.json(
    r ? { request: { id: r.id, court: r.court, from: r.from, to: r.to, cams: r.cams } } : {},
    { headers: { "Cache-Control": "no-store" } },
  );
}
