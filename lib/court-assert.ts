import { createHmac } from "node:crypto";
import { ObjectId } from "mongodb";
import { devLoginEnabled } from "@/auth";
import { getDb } from "@/lib/mongodb";
import type { AccountRole, UserDoc, UserRole } from "@/lib/types";

/**
 * Who a VAR visitor is, signed for the court PC (2026-12-09, one website: the court PC's site is this address's
 * /court, padel_analytics `inout/court_web/site_auth.py`). The host Caddy asks `/api/court-gate` before every
 * /court request (forward_auth) and passes the answer on as `X-Padel-Assert`; the court PC checks the signature
 * with the same `COURT_ASSERT_SECRET` and believes it only through its link, under /court.
 *
 *   v1.<base64url JSON {sub, name, email, role, iat, exp}>.<base64url HMAC-SHA256(secret, "v1." + payload)>
 *
 * The user is read again from Mongo (cached a minute), so a deleted user or a changed role takes effect within a
 * minute even though the login cookie lasts longer.
 *
 * A court's account (role "court", 2026-12-28) comes with its court (`court: "court3"`): the court PC takes it for the
 * tablet of that court.
 */
export const ASSERT_TTL_S = 120;
const CACHE_MS = 60_000;

type Who = { sub: string; name: string; email: string; role: AccountRole; court?: string };
// On globalThis: lib/accounts.ts takes an account out of it when it changes, from another route's copy of this module.
const cache = ((globalThis as unknown as { __padelWhoV1?: Map<string, { at: number; who: Who | null }> }).__padelWhoV1 ??= new Map());

async function current(id: string): Promise<Who | null> {
  const hit = cache.get(id);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.who;
  let who: Who | null = null;
  try {
    if (ObjectId.isValid(id)) {
      const u = await (await getDb())
        .collection<UserDoc>("users")
        .findOne({ _id: new ObjectId(id) }, { projection: { passwordHash: 0 } });
      if (u) who = { sub: id, name: u.name, email: u.email ?? "", role: u.role, ...(u.role === "court" && u.court ? { court: u.court } : {}) };
    }
  } catch {
    // the database is unreachable: the last answer if there is one, else nobody
    return hit ? hit.who : null;
  }
  cache.set(id, { at: Date.now(), who });
  return who;
}

export function signAssertion(who: Who, secret: string, now = Math.floor(Date.now() / 1000)): string {
  const payload = Buffer.from(JSON.stringify({ ...who, iat: now, exp: now + ASSERT_TTL_S })).toString("base64url");
  const sig = createHmac("sha256", secret).update(`v1.${payload}`).digest("base64url");
  return `v1.${payload}.${sig}`;
}

/** The signed identity of a session's user, or null (no secret set, no such user any more). */
export async function courtAssertion(user: { id?: string; role?: string; name?: string | null; email?: string | null }) {
  const secret = process.env.COURT_ASSERT_SECRET;
  if (!secret || secret.length < 32 || !user.id) return null;
  let who: Who | null;
  // the database-free dev login under the same rule as auth.ts (a production build only with LOCAL_LOGIN=1 and no
  // MONGODB_URI, the court PC's simulation since 2026-12-11)
  if (user.id === "dev" && devLoginEnabled()) {
    who = { sub: "dev", name: user.name ?? "Dev user", email: user.email ?? "", role: (user.role as UserRole) ?? "admin" };
  } else {
    who = await current(user.id);
  }
  return who ? signAssertion(who, secret) : null;
}
