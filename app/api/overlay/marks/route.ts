import { NextResponse } from "next/server";
import { getCourt } from "@/lib/courts";
import { readMarks } from "@/lib/marks";

export const dynamic = "force-dynamic";

/** GET /api/overlay/marks?court=<slug>  (session, see proxy.ts) -> { games: CourtMarks[] }: the line calls
 *  and points of each game the court PC sent (kept 24 h), each mark on its camera's own recording clock. The
 *  replay console asks every 10 s. */
export async function GET(req: Request) {
  const slug = new URL(req.url).searchParams.get("court") ?? "";
  const court = await getCourt(slug);
  if (!court) return NextResponse.json({ error: "unknown court" }, { status: 404 });
  return NextResponse.json({ games: await readMarks(court.slug) }, { headers: { "Cache-Control": "no-store" } });
}
