import { NextResponse } from "next/server";
import { chunkPath, getRequest } from "@/lib/drawn";
import { serveFile } from "@/lib/http";
import { screenRefused } from "@/lib/screen-session";

export const dynamic = "force-dynamic";

/** GET /api/drawn/<id>/file?name=<piece>  (session required, see proxy.ts) */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const name = new URL(req.url).searchParams.get("name") ?? "";
  const refused = await screenRefused(getRequest(id)?.court);
  if (refused) return refused;
  const p = chunkPath(id, name);
  if (!p) return NextResponse.json({ error: "not found" }, { status: 404 });
  return serveFile(req, p, "video/mp4");
}
