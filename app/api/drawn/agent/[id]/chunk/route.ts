import { NextResponse } from "next/server";
import { addChunk, agentAuthorized } from "@/lib/drawn";

export const dynamic = "force-dynamic";

/** POST /api/drawn/agent/<id>/chunk?cam=<path>&start=<ms>&end=<ms>, body = one drawn MP4 piece
 *  (the detector PC, Bearer = PUBLISH_PASS). 410 = nobody asks for that drawing any more: stop. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!agentAuthorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await ctx.params;
  const q = new URL(req.url).searchParams;
  const data = Buffer.from(await req.arrayBuffer());
  const res = await addChunk(id, q.get("cam") ?? "", Number(q.get("start")), Number(q.get("end")), data);
  if (res === "gone") return NextResponse.json({ error: "gone" }, { status: 410 });
  if (res === "bad") return NextResponse.json({ error: "bad piece" }, { status: 400 });
  return NextResponse.json({ ok: true }, { status: 201 });
}
