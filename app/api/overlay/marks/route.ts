import { NextResponse } from "next/server";
import { getCourt } from "@/lib/courts";
import { etagMatches, textResponse } from "@/lib/http";
import { marksReply } from "@/lib/marks";

export const dynamic = "force-dynamic";

/** GET /api/overlay/marks?court=<slug>  (session, see proxy.ts) -> { games: CourtMarks[] }: the line calls
 *  and points of each game the court PC sent (kept 24 h), each mark on its camera's own recording clock. The
 *  replay console asks every 10 s. If-None-Match with the last ETag -> 304 with no body (the list only changes
 *  when the court PC sends a game's marks). */
export async function GET(req: Request) {
  const slug = new URL(req.url).searchParams.get("court") ?? "";
  const court = await getCourt(slug);
  if (!court) return NextResponse.json({ error: "unknown court" }, { status: 404 });
  const { body, etag } = await marksReply(court.slug);
  if (etagMatches(req, etag)) {
    return new Response(null, { status: 304, headers: { ETag: etag, "Cache-Control": "no-store" } });
  }
  const res = textResponse(req, body, "application/json");
  res.headers.set("ETag", etag);
  return res;
}
