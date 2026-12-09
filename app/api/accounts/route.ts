import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/auth";
import { AccountError, addAccount, adminById, listAccounts } from "@/lib/accounts";

export const dynamic = "force-dynamic";

/** The website's accounts (admins only; the role read again from the database): GET the list, POST a new one
 *  `{ name, email?, password, role }`. A change must come as JSON from this site (a form elsewhere cannot). */
export async function GET() {
  const session = await auth();
  if (!(await adminById(session?.user?.id))) return NextResponse.json({ error: "admins only" }, { status: 403 });
  return NextResponse.json({ accounts: await listAccounts(), me: session!.user!.id }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!(await adminById(session?.user?.id))) return NextResponse.json({ error: "admins only" }, { status: 403 });
  if (!req.headers.get("content-type")?.includes("application/json")) return NextResponse.json({ error: "JSON only" }, { status: 415 });
  try {
    return NextResponse.json({ account: await addAccount(await req.json()) });
  } catch (e) {
    if (e instanceof AccountError) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
}
