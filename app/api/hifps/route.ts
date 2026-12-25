import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getCourt } from "@/lib/courts";
import { createPlainRequest, serialize } from "@/lib/drawn";
import { screenRefused } from "@/lib/screen-session";

export const dynamic = "force-dynamic";

const BEFORE_MS = 2_500;
const AFTER_MS = 5_500;

/** POST { courtSlug, camera, at, before? } -> the 120 fps view of a detector camera (lib/drawn.ts, kind "plain"):
 *  the seconds around `at` (the camera's own recording clock, ms: the moment on screen minus its Align
 *  offset) as the court PC recorded them, every frame, full size. The court PC sends the piece holding `at`
 *  first. Poll GET /api/drawn/<id>; the pieces are /api/drawn/<id>/file. */
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const body = (await req.json().catch(() => null)) as
    | { courtSlug?: unknown; camera?: unknown; at?: unknown; before?: unknown }
    | null;
  const courtSlug = typeof body?.courtSlug === "string" ? body.courtSlug : "";
  const camera = typeof body?.camera === "string" ? body.camera : "";
  const at = Number(body?.at);
  const refused = await screenRefused(courtSlug);
  if (refused) return refused;
  const court = await getCourt(courtSlug);
  if (!court) return NextResponse.json({ error: "unknown court" }, { status: 404 });
  if (!court.cameras.some((c) => c.path === camera) || !/-det-/.test(camera))
    return NextResponse.json({ error: "not a detector camera of this court" }, { status: 400 });
  if (!Number.isFinite(at) || at < Date.now() - 6 * 3600_000 || at > Date.now() + 60_000)
    return NextResponse.json({ error: "at: a moment of the last 6 hours (ms)" }, { status: 400 });
  // `before`: how much ahead of `at` to include (default 2.5 s; slow play asking for the next seconds: 0.5)
  const before = Number.isFinite(Number(body?.before)) ? Math.max(0, Math.min(BEFORE_MS, Number(body?.before))) : BEFORE_MS;
  const r = await createPlainRequest(courtSlug, camera, at - before, at + AFTER_MS, at);
  return NextResponse.json({ request: serialize(r) }, { status: 201 });
}
