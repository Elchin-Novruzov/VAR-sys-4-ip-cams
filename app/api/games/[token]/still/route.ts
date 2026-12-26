import { gameByToken, stillOfGame } from "@/lib/games";
import { immutableBytes } from "@/lib/http";

export const dynamic = "force-dynamic";

/** GET /api/games/<token>/still?camera=<path>&at=<ms>  (public; the token is the only key): the game's picture then. */
export async function GET(req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const q = new URL(req.url).searchParams;
  const g = await gameByToken(token);
  const jpg = g && (await stillOfGame(g, q.get("camera") ?? "", Number(q.get("at"))));
  return jpg ? immutableBytes(jpg, "image/jpeg") : new Response("not found", { status: 404, headers: { "Cache-Control": "no-store" } });
}
