import { NextResponse } from "next/server";
import { videoName } from "@/lib/clips";
import { clubMode } from "@/lib/club-mode";
import { getCourt } from "@/lib/courts";
import { gameByToken, partOfGame } from "@/lib/games";
import { serveBytes } from "@/lib/http";
import { byClubClock, fmtDateTime } from "@/lib/time";

export const dynamic = "force-dynamic";

/** GET /api/games/<token>/video?camera=<path>&from=<ms>&to=<ms> | &points=all [&download=1]  (public; the token is the
 *  only key): one part of a game, made of its pictures as it is sent (lib/game-film.ts). */
export async function GET(req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const g = await gameByToken(token);
  if (!g) return NextResponse.json({ error: "not found" }, { status: 404 });
  const q = new URL(req.url).searchParams;
  const all = q.get("points") === "all";
  const ask = all ? ("points" as const) : { from: Number(q.get("from")), to: Number(q.get("to")) };
  const part = await partOfGame(g, q.get("camera") ?? "", ask);
  if ("status" in part) return NextResponse.json({ error: part.error }, { status: part.status });
  const court = (await getCourt(g.court))?.name ?? g.court;
  const when = fmtDateTime(byClubClock(all ? g.start : Number(q.get("from")), clubMode())).slice(0, all ? 16 : 19).replaceAll(":", "-");
  return serveBytes(req, part.bytes, part.read, "video/mp4", videoName([court, when]), { tag: part.tag, save: q.get("download") === "1" });
}
