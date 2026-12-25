import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getCourt } from "@/lib/courts";
import { createRequest, serialize } from "@/lib/drawn";
import { screenRefused } from "@/lib/screen-session";

export const dynamic = "force-dynamic";

/** POST { courtSlug, seconds?, to? } -> a drawn-replay request for the court's detector cameras: the
 *  `seconds` (default 120) before `to` (default now). The detector PC picks it up and sends 5-second pieces (lib/drawn.ts). */
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { courtSlug?: unknown; seconds?: unknown; to?: unknown } | null;
  const courtSlug = typeof body?.courtSlug === "string" ? body.courtSlug : "";
  const seconds = Number(body?.seconds ?? 120);
  // `to`: the end of the span (ms), e.g. 30 s after the moment the replay shows; default now
  const to = Number(body?.to);
  const toOk = Number.isFinite(to) && to > Date.now() - 6 * 3600_000 && to <= Date.now() + 60_000;
  const refused = await screenRefused(courtSlug);
  if (refused) return refused;
  if (!(await getCourt(courtSlug))) return NextResponse.json({ error: "unknown court" }, { status: 404 });
  if (!(seconds >= 5 && seconds <= 600)) return NextResponse.json({ error: "seconds: 5 to 600" }, { status: 400 });
  const r = await createRequest(courtSlug, seconds, toOk ? Math.min(to, Date.now()) : undefined, session.user.id);
  return NextResponse.json({ request: serialize(r) }, { status: 201 });
}
