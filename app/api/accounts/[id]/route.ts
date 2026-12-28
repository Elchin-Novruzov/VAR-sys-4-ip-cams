import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/auth";
import { AccountError, adminById, changeAccount, removeAccount } from "@/lib/accounts";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** One account (admins only): PATCH `{ name?, email?, role?, court?, password? }`, DELETE. Never your own role or
 *  account, never the last admin (lib/accounts.ts). */
export async function PATCH(req: NextRequest, { params }: Ctx) {
  const session = await auth();
  const actor = await adminById(session?.user?.id);
  if (!actor) return NextResponse.json({ error: "admins only" }, { status: 403 });
  if (!req.headers.get("content-type")?.includes("application/json")) return NextResponse.json({ error: "JSON only" }, { status: 415 });
  try {
    return NextResponse.json({ account: await changeAccount((await params).id, await req.json(), actor) });
  } catch (e) {
    if (e instanceof AccountError) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
}

export async function DELETE(req: NextRequest, { params }: Ctx) {
  const session = await auth();
  const actor = await adminById(session?.user?.id);
  if (!actor) return NextResponse.json({ error: "admins only" }, { status: 403 });
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return NextResponse.json({ error: "forbidden" }, { status: 403 });
  try {
    await removeAccount((await params).id, actor);
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof AccountError) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
}
