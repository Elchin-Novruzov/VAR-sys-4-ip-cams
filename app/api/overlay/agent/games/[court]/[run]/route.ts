import { NextResponse } from "next/server";
import { agentAuthorized } from "@/lib/drawn";
import { dropGame, gameOf, keepGame, type KeptGame } from "@/lib/games";
import { MARKS_COURT_RE, MARKS_RUN_RE } from "@/lib/marks";
import { readUpload } from "@/lib/overlay";

export const dynamic = "force-dynamic";

/** /api/overlay/agent/games/<court>/<run>  (the court PC, Bearer token; outside proxy.ts like its other uploads):
 *  POST: the players want the videos of this game (lib/games.ts read() has the body's form) -> the page's token;
 *  GET: how far its videos are; DELETE: they go now. */
type Ctx = { params: Promise<{ court: string; run: string }> };

async function which(req: Request, ctx: Ctx): Promise<{ court: string; run: string } | NextResponse> {
  if (!agentAuthorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { court, run } = await ctx.params;
  if (!MARKS_COURT_RE.test(court)) return NextResponse.json({ error: "bad court" }, { status: 400 });
  if (!MARKS_RUN_RE.test(run)) return NextResponse.json({ error: "bad run" }, { status: 400 });
  return { court, run };
}

const answer = (g: KeptGame) =>
  NextResponse.json({ token: g.token, until: g.until, points: g.points.length, cameras: g.cameras.map((c) => ({ path: c.path, state: c.state })) });

export async function POST(req: Request, ctx: Ctx) {
  const at = await which(req, ctx);
  if (at instanceof NextResponse) return at;
  const up = await readUpload(req);
  if ("error" in up) return NextResponse.json({ error: up.error }, { status: up.status });
  const r = await keepGame(at.court, at.run, up.json);
  return "game" in r ? answer(r.game) : NextResponse.json({ error: r.error }, { status: r.status });
}

export async function GET(req: Request, ctx: Ctx) {
  const at = await which(req, ctx);
  if (at instanceof NextResponse) return at;
  const g = await gameOf(at.court, at.run);
  return g ? answer(g) : NextResponse.json({ error: "not kept" }, { status: 404 });
}

export async function DELETE(req: Request, ctx: Ctx) {
  const at = await which(req, ctx);
  if (at instanceof NextResponse) return at;
  const g = await gameOf(at.court, at.run);
  if (g) await dropGame(g);
  return NextResponse.json({ ok: true });
}
