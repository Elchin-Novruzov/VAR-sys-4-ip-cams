import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { clipStill } from "@/lib/clip-still";
import { clipsOf, getClipFor } from "@/lib/clips";
import { serveFile } from "@/lib/http";

export const dynamic = "force-dynamic";

/** GET /api/clips/<id>/still: one picture of it (session required, see proxy.ts; a player gets his own clips' only) */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const clip = await getClipFor(id, clipsOf((await auth())?.user)).catch(() => null);
  const file = clip && (await clipStill(clip));
  if (!file) return NextResponse.json({ error: "not found" }, { status: 404 });
  return serveFile(req, file, "image/jpeg");
}
