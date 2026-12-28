import NextAuth from "next-auth";
import type { Provider } from "next-auth/providers";
import Credentials from "next-auth/providers/credentials";
import { encode as defaultEncode } from "next-auth/jwt";
import { CredentialsSignin } from "next-auth";
import { compare } from "bcryptjs";
import { failed, findLogin, passwordStamp, screenNow, succeeded, throttled } from "@/lib/accounts";
import { clubMode } from "@/lib/club-mode";
import { loginEnded } from "@/lib/ended";
import { TICKET_SESSION_S, takeTicket } from "@/lib/ticket";

// Same session policy as the labeling site: "remember me" controls the JWT's
// own exp claim; the cookie itself is always set for REMEMBER_MAX_AGE.
const DEFAULT_MAX_AGE = 8 * 60 * 60; // 8 hours
const REMEMBER_MAX_AGE = 30 * 24 * 60 * 60; // 30 days

/** Whether the login that needs no database (DEV_LOGIN_EMAIL / DEV_LOGIN_PASSWORD, `dev@local` / `dev`) is
 *  honoured: on any development server, and in a production build only with LOCAL_LOGIN=1 AND no database at all.
 *  Since 2026-12-11 the court PC's simulation runs this site as a production build (padel_analytics
 *  court_web/rehearse.py --var): its development server took about 3 times as long to show replay's six pictures
 *  (6.5-7.8 s against 2.0-2.3 s, measured 2026-12-10). The VPS always has MONGODB_URI, so LOCAL_LOGIN cannot switch
 *  this on there; never set it there anyway. lib/court-assert.ts asks the same question. */
export function devLoginEnabled(): boolean {
  if (process.env.NODE_ENV !== "production") return true;
  return process.env.LOCAL_LOGIN === "1" && !process.env.MONGODB_URI;
}

/** The login that needs no database, so the simulator can be demoed on a laptop (devLoginEnabled says when). */
function devLogin(email: string, password: string) {
  if (!devLoginEnabled()) return null;
  const devEmail = process.env.DEV_LOGIN_EMAIL;
  const devPass = process.env.DEV_LOGIN_PASSWORD;
  if (!devEmail || !devPass) return null;
  if (email.toLowerCase() !== devEmail.toLowerCase() || password !== devPass) return null;
  return { id: "dev", email: devEmail, name: "Dev user", role: "admin" as const };
}

/** Too many wrong tries: the login page says to wait. */
export class Throttled extends CredentialsSignin {
  code = "throttled";
}

/** The login page's way in: a name and a password of our database. */
const byPassword = Credentials({
  credentials: {
    // an email or, since 2026-12-09, a name (lib/accounts.ts findLogin); the field keeps its name
    email: { label: "Email or name", type: "text" },
    password: { label: "Password", type: "password" },
    remember: { label: "Remember me", type: "text" },
  },
  authorize: async (credentials, request) => {
    const login = credentials?.email;
    const password = credentials?.password;
    if (typeof login !== "string" || typeof password !== "string") return null;
    const remember = credentials.remember === "true";

    const dev = devLogin(login, password);
    if (dev) return { ...dev, remember };

    // five wrong tries per login (twenty per address) in five minutes, then wait (lib/accounts.ts)
    const address = (request?.headers?.get("x-forwarded-for") ?? "").split(",")[0].trim() || "?";
    if (throttled(login, address)) throw new Throttled();
    const user = await findLogin(login);
    const valid = user ? await compare(password, user.passwordHash) : false;
    if (!user || !valid) {
      failed(login, address);
      return null;
    }
    succeeded(login);
    // a court's account (2026-12-28): whoever signs in with it is that court's screen, and stays signed in; nobody stands
    // there to do it again
    if (user.role === "court") {
      if (!user.court) return null;
      return { id: user._id!.toString(), email: null, name: user.name, role: "screen" as const, court: user.court, stamp: passwordStamp(user), remember: true };
    }
    return { id: user._id!.toString(), email: user.email ?? null, name: user.name, role: user.role, remember };
  },
});

/** A ticket's visitor has this before his name in the court website: never one of our database's ids. */
const COURT_ID = "court:";

/** The way in of club mode (lib/club-mode.ts): the court website's signed ticket, used once (lib/ticket.ts,
 *  app/court-login/route.ts). The name and the role are the ticket's; there is no user to look up here. */
const byTicket = Credentials({
  id: "court-ticket",
  name: "Court website",
  credentials: { ticket: { label: "Ticket", type: "text" } },
  authorize: async (credentials) => {
    const t = takeTicket(credentials?.ticket);
    if (!t) return null;
    return { id: `${COURT_ID}${t.sub}`, name: t.name, role: t.role, court: t.court, home: t.home, endAt: t.iat + TICKET_SESSION_S };
  },
});

export const { handlers, auth, signIn, signOut } = NextAuth({
  session: { strategy: "jwt", maxAge: REMEMBER_MAX_AGE },
  pages: { signIn: "/login" },
  trustHost: true,
  jwt: {
    encode: async (params) => {
      const remember = params.token?.remember === true;
      const endAt = params.token?.endAt;
      const maxAge =
        typeof endAt === "number"
          ? Math.max(1, Math.floor(endAt - Date.now() / 1000)) // a ticket's session: what is left of it, never more
          : remember
            ? REMEMBER_MAX_AGE
            : DEFAULT_MAX_AGE;
      return defaultEncode({ ...params, maxAge });
    },
  },
  // one way in, never both: a site with the database has no ticket login, a court's own computer no password login
  providers: [clubMode() ? byTicket : byPassword] as Provider[],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        // without a role: the lowest one, never staff (every account has one, and every session since the first
        // version of this site carries the role it was signed in with)
        token.role = user.role ?? "player";
        token.remember = user.remember ?? false;
        if (user.endAt) {
          token.court = user.court ?? null;
          token.home = user.home; // (undefined is not written into the session)
          token.endAt = user.endAt;
        } else if (user.role === "screen") {
          token.court = user.court ?? null;
          token.stamp = user.stamp;
        }
      }
      // every page renews the session; a ticket's session still ends 12 hours after its ticket (null = signed out),
      // or at once when the court website has ended that login (lib/ended.ts)
      if (typeof token.endAt === "number") {
        if (Date.now() / 1000 >= token.endAt) return null;
        if (loginEnded(String(token.id).slice(COURT_ID.length), token.endAt - TICKET_SESSION_S)) return null;
      } else if (token.role === "screen") {
        // a court's account that was deleted, or given a new password or another court: within a minute, on every page
        const now = await screenNow(token.id, token.stamp);
        if (now === null) return null;
        if (now) token.court = now.court;
      }
      return token;
    },
    session({ session, token }) {
      if (session.user && token.id) {
        session.user.id = token.id;
        session.user.role = token.role ?? "player";
        if (typeof token.endAt === "number" || token.role === "screen") session.user.court = token.court ?? null;
        if (token.home) session.user.home = token.home;
      }
      return session;
    },
  },
});
