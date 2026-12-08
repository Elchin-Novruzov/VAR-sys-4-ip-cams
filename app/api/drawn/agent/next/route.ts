import { NextResponse } from "next/server";
import { agentAuthorized, nextRequest } from "@/lib/drawn";

export const dynamic = "force-dynamic";

/** GET /api/drawn/agent/next?court=<slug>[&kind=plain]  (the detector PC, Bearer = PUBLISH_PASS; public in
 *  proxy.ts): the oldest request waiting to be drawn, or nothing. Also its heartbeat ("court PC online").
 *  kind=plain: the 120 fps view's requests (their own queue; an agent that does not ask never gets them). */
export async function GET(req: Request) {
  if (!agentAuthorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const q = new URL(req.url).searchParams;
  const court = q.get("court") ?? "";
  if (!/^[a-z0-9][a-z0-9_-]{0,23}$/.test(court)) return NextResponse.json({ error: "bad court" }, { status: 400 });
  const r = nextRequest(court, q.get("kind") === "plain" ? "plain" : "drawn");
  return NextResponse.json(
    r ? { request: { id: r.id, kind: r.kind, at: r.at ?? null, court: r.court, from: r.from, to: r.to, cams: r.cams } } : {},
    { headers: { "Cache-Control": "no-store" } },
  );
}
