import { NextResponse } from "next/server";
import { agentAuthorized } from "@/lib/drawn";
import { MARKS_COURT_RE, MARKS_RUN_RE, saveMarks } from "@/lib/marks";
import { readUpload } from "@/lib/overlay";

export const dynamic = "force-dynamic";

/** PUT /api/overlay/agent/marks/<court>/<run>  (the court PC, Bearer token; public in proxy.ts under
 *  /api/overlay/agent/): one game's line calls and points for the replay bar, the whole list each time it
 *  changes. Each mark is timed on the recording clock of the camera it names. Format: lib/marks.ts. */
export async function PUT(req: Request, ctx: { params: Promise<{ court: string; run: string }> }) {
  if (!agentAuthorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { court, run } = await ctx.params;
  if (!MARKS_COURT_RE.test(court)) return NextResponse.json({ error: "bad court" }, { status: 400 });
  if (!MARKS_RUN_RE.test(run)) return NextResponse.json({ error: "bad run" }, { status: 400 });
  const up = await readUpload(req);
  if ("error" in up) return NextResponse.json({ error: up.error }, { status: up.status });
  const r = await saveMarks(court, run, up.json);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ ok: true, count: r.count });
}
