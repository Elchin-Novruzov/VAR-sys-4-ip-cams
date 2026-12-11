import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { encode as defaultEncode } from "next-auth/jwt";
import { CredentialsSignin } from "next-auth";
import { compare } from "bcryptjs";
import { failed, findLogin, succeeded, throttled } from "@/lib/accounts";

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

export const { handlers, auth, signIn, signOut } = NextAuth({
  session: { strategy: "jwt", maxAge: REMEMBER_MAX_AGE },
  pages: { signIn: "/login" },
  trustHost: true,
  jwt: {
    encode: async (params) => {
      const remember = params.token?.remember === true;
      const maxAge = remember ? REMEMBER_MAX_AGE : DEFAULT_MAX_AGE;
      return defaultEncode({ ...params, maxAge });
    },
  },
  providers: [
    Credentials({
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
        return { id: user._id!.toString(), email: user.email ?? null, name: user.name, role: user.role, remember };
      },
    }),
  ],
  callbacks: {
    jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.role = user.role ?? "staff";
        token.remember = user.remember ?? false;
      }
      return token;
    },
    session({ session, token }) {
      if (session.user && token.id) {
        session.user.id = token.id;
        session.user.role = token.role ?? "staff";
      }
      return session;
    },
  },
});
