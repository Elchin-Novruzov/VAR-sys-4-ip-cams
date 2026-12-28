import { NextResponse } from "next/server";
import { auth } from "@/auth";

/**
 * The second look at the court's own touch screen (lib/screen-rules.ts), for the routes whose court comes in the
 * body or behind an id, where proxy.ts cannot see it: the 403 to give when the visitor is a screen and `court` is not
 * its own, else null.
 */
export async function screenRefused(court: string | null | undefined): Promise<Response | null> {
  const user = (await auth())?.user;
  if (user?.role !== "screen" || (user.court && user.court === court)) return null;
  return NextResponse.json({ error: "this screen is for its own court only" }, { status: 403 });
}
