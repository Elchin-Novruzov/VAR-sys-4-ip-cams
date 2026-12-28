import { NextResponse, type NextRequest } from "next/server";
import { auth, signOut } from "@/auth";
import { passwordOf, throttled } from "@/lib/accounts";
import { clubMode } from "@/lib/club-mode";

export const dynamic = "force-dynamic";

/**
 * Sign out, then the login page: for the court part of the site (/court, the court PC's pages), whose "Log out"
 * must end this login too (one website, 2026-12-09). A form POST from this site only; public in proxy.ts, so a
 * visitor already signed out also lands on /login. On a court's own computer (lib/club-mode.ts) the court website is
 * the front door: there it leads to /court/.
 *
 * A court's own screen (a court's account, 2026-12-28) stands where everybody can touch it: it goes only with the account's
 * password (`password` in the form), and answers in JSON, because its page has to say when that was wrong.
 */
export async function POST(req: NextRequest) {
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const user = (await auth())?.user;
  if (user?.role === "screen" && !clubMode()) {
    const password = (await req.formData().catch(() => null))?.get("password");
    const address = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "?";
    if (throttled(user.id, address)) return NextResponse.json({ ok: false, error: "wait" }, { status: 429 });
    if (!(await passwordOf(user.id, typeof password === "string" ? password : "", address))) {
      return NextResponse.json({ ok: false, error: "wrong" }, { status: 403 });
    }
    await signOut({ redirect: false });
    return NextResponse.json({ ok: true });
  }
  await signOut({ redirect: false });
  return new NextResponse(null, { status: 303, headers: { Location: clubMode() ? "/court/" : "/login" } });
}
