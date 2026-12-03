import { NextResponse } from "next/server";
import { getCourt } from "@/lib/courts";
import { availability } from "@/lib/overlay";
import type { OverlayAvailability } from "@/lib/types";

export const dynamic = "force-dynamic";

/** GET /api/overlay/available?court=<slug>  (session, see proxy.ts)
 *  -> { cameras: { <camera>: { static, first, last } } } for the court's cameras that have drawings:
 *  whether a fixed drawing exists, and the span of the uploaded minutes (camera clock, ms). The replay
 *  page asks every 10 s and shows the Drawings / Analytics buttons when any camera has something. */
export async function GET(req: Request) {
  const slug = new URL(req.url).searchParams.get("court") ?? "";
  const court = await getCourt(slug);
  if (!court) return NextResponse.json({ error: "unknown court" }, { status: 404 });
  const cameras: Record<string, OverlayAvailability> = {};
  await Promise.all(
    court.cameras.map(async (c) => {
      const a = await availability(c.path);
      if (a.static || a.first !== null) cameras[c.path] = a;
    }),
  );
  return NextResponse.json({ cameras }, { headers: { "Cache-Control": "no-store" } });
}
