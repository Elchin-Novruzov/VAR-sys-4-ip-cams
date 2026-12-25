import { NextResponse, type NextRequest } from "next/server";
import { AuthError } from "next-auth";
import { signIn } from "@/auth";
import { clubMode, safeTo } from "@/lib/club-mode";
import { checkTicket } from "@/lib/ticket";

export const dynamic = "force-dynamic";

/**
 * GET /court-login?t=<ticket>&to=<page> -- club mode's way in (lib/club-mode.ts): the court website has signed the
 * visitor in and sends him here with a ticket (lib/ticket.ts). A good one becomes an ordinary session of this site
 * (auth.ts, the "court-ticket" provider) and the visitor goes on to `to`, a page of this site and nothing else. An
 * old, used or made-up one gets the page that says so, with one button: a redirect back to the court website would
 * send him round and round when something is wrong.
 *
 * Outside proxy.ts (its matcher): the old session's cookie would be renewed on the same answer. 404 on a site
 * that is not in club mode.
 */
export async function GET(req: NextRequest) {
  if (!clubMode()) return new NextResponse("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  const query = new URL(req.url).searchParams;
  const ticket = query.get("t");
  const to = safeTo(query.get("to"));
  // looked at first: signIn() writes an error with its stack to the log for every ticket that is not good
  if (checkTicket(ticket)) {
    try {
      await signIn("court-ticket", { ticket, redirect: false });
      return go(to);
    } catch (e) {
      // the same ticket twice at one moment: the other request had it
      if (!(e instanceof AuthError)) throw e;
    }
  }
  return go(`/court-login/again?to=${encodeURIComponent(to)}`);
}

/** Asking without wanting the page (a link checker, a preview) must not use the ticket up. */
export function HEAD() {
  return new NextResponse(null, { status: clubMode() ? 405 : 404, headers: { Allow: "GET", "Cache-Control": "no-store" } });
}

/** The path only (the browser keeps the address it knows this site by); the ticket is not told to the next page. */
function go(path: string) {
  return new NextResponse(null, {
    status: 303,
    headers: { Location: path, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" },
  });
}
