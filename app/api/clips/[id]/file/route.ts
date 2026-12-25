import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { clipFileName, clipFilePath, clipsOf, getClipFor } from "@/lib/clips";
import { serveFile } from "@/lib/http";
import { getLang } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";

/** GET /api/clips/<id>/file?camera=<path>  (session required, see proxy.ts; a player gets his own clips' only) */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const camera = new URL(req.url).searchParams.get("camera") ?? "";
  const clip = await getClipFor(id, clipsOf((await auth())?.user)).catch(() => null);
  if (!clip) return NextResponse.json({ error: "not found" }, { status: 404 });
  const p = clipFilePath(clip, camera);
  if (!p) return NextResponse.json({ error: "not found" }, { status: 404 });
  return serveFile(req, p, "video/mp4", await clipFileName(clip, camera, await getLang()));
}
