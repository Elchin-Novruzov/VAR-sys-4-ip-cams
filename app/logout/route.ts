import { NextResponse, type NextRequest } from "next/server";
import { signOut } from "@/auth";

export const dynamic = "force-dynamic";

/**
 * Sign out, then the login page: for the court part of the site (/court, the court PC's pages), whose "Log out"
 * must end this login too (one website, 2026-12-09). A form POST from this site only; public in proxy.ts, so a
 * visitor already signed out also lands on /login.
 */
export async function POST(req: NextRequest) {
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  await signOut({ redirect: false });
  return new NextResponse(null, { status: 303, headers: { Location: "/login" } });
}
