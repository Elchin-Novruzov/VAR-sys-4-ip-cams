import type { NextRequest } from "next/server";

import { handlers } from "@/auth";

export const { GET } = handlers;

/** Auth.js reads what is sent whole, before it looks who sends it, and `proxy.ts` (whose limit is Next's) leaves these addresses out: one
 *  endless question filled the memory of the site (1 GB sent = 1 GB held, 24 December 2026). Our own pages sign in by a server action. */
export async function POST(req: NextRequest) {
  return Number(req.headers.get("content-length") ?? NaN) <= 100_000 ? handlers.POST(req) : new Response("Too much", { status: 413, headers: { Connection: "close" } });
}
