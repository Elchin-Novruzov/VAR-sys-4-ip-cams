import { NextResponse } from "next/server";
import { agentAuthorized, setState, type DrawnState } from "@/lib/drawn";

export const dynamic = "force-dynamic";

const STATES: DrawnState[] = ["drawing", "done", "error"];

/** POST /api/drawn/agent/<id>/status { state: drawing|done|error, message? }  (the detector PC). */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!agentAuthorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await ctx.params;
  const body = (await req.json().catch(() => null)) as { state?: unknown; message?: unknown } | null;
  const state = STATES.find((s) => s === body?.state);
  if (!state) return NextResponse.json({ error: "bad state" }, { status: 400 });
  const message = typeof body?.message === "string" ? body.message.slice(0, 300) : undefined;
  if (!setState(id, state, message)) return NextResponse.json({ error: "gone" }, { status: 410 });
  return NextResponse.json({ ok: true });
}
