import { NextResponse } from "next/server";
import { getRequest, serialize } from "@/lib/drawn";
import { screenRefused } from "@/lib/screen-session";

export const dynamic = "force-dynamic";

/** GET /api/drawn/<id>  (session required, see proxy.ts): its state and the pieces drawn so far. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const r = getRequest(id);
  const refused = await screenRefused(r?.court);
  if (refused) return refused;
  if (!r) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json({ request: serialize(r) }, { headers: { "Cache-Control": "no-store" } });
}
