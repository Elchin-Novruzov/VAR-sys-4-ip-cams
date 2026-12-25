import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { deleteClip } from "@/lib/clips";

export const dynamic = "force-dynamic";

/** DELETE /api/clips/<id> -- a saved clip goes for good: its videos, its place in the list, its share link. Admins and
 *  staff only (the button asks first, components/delete-clip.tsx), and only from a page of this site. */
export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (session.user.role !== "admin" && session.user.role !== "staff") {
    return NextResponse.json({ error: "staff only" }, { status: 403 });
  }
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const { id } = await ctx.params;
  try {
    if (!(await deleteClip(id))) return NextResponse.json({ error: "not found" }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 503 });
  }
}
