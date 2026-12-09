import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { courtAssertion } from "@/lib/court-assert";

export const dynamic = "force-dynamic";

/**
 * The host Caddy's question before every /court request (forward_auth, `inout/court_web/link.py --site --gate`):
 * who is this visitor? Always 200 -- with `X-Padel-Assert` (lib/court-assert.ts) when someone is signed in, without
 * it when not (the court site then sends them to /login). Closed to the public by the host Caddy (404); left out of
 * proxy.ts, so a signed-out visitor gets 200, not 401.
 */
export async function GET() {
  const headers = new Headers({ "Cache-Control": "no-store" });
  try {
    const session = await auth();
    const a = session?.user ? await courtAssertion(session.user) : null;
    if (a) headers.set("X-Padel-Assert", a);
  } catch {
    // never an error here: Caddy would show it instead of the court page
  }
  return new NextResponse(null, { status: 200, headers });
}
