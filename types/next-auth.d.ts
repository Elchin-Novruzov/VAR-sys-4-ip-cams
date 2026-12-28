import type { DefaultSession } from "next-auth";
import type { SessionRole } from "@/lib/types";

declare module "next-auth" {
  interface Session {
    /** court: the only court a "screen" may open (its account's, or a ticket's: lib/ticket.ts); null without one. home: where he came
     *  from, the court website at another address than this one */
    user: DefaultSession["user"] & { id: string; role: SessionRole; court?: string | null; home?: string };
  }
  interface User {
    id?: string;
    role?: SessionRole;
    remember?: boolean;
    court?: string | null;
    home?: string;
    endAt?: number;
    stamp?: string;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id?: string;
    role?: SessionRole;
    remember?: boolean;
    court?: string | null;
    home?: string;
    /** a court's account: of the password it signed in with (lib/accounts.ts screenNow) */
    stamp?: string;
    /** a ticket's session: the second (epoch) it ends, however often it is renewed (auth.ts) */
    endAt?: number;
  }
}
