import type { Metadata } from "next";
import { auth } from "@/auth";
import { adminById } from "@/lib/accounts";
import { isDbConfigured } from "@/lib/mongodb";
import { AccountsAdmin } from "@/components/accounts-admin";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Accounts" };

/** The website's accounts (2026-12-09, one website): one login for the VAR part and the court part (/court).
 *  Admins only, the role read again from the database. The court PC's own accounts stay for its club network. */
export default async function AccountsPage() {
  const session = await auth();
  const admin = isDbConfigured() ? await adminById(session?.user?.id) : null;
  return (
    <div className="stage min-h-[calc(100dvh-var(--chrome-top))]">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-10 space-y-6 sm:space-y-8">
        <div className="space-y-1">
          <div className="eyebrow rise">Padel Center Baku · one login</div>
          <h1 className="display text-6xl sm:text-7xl rise" style={{ ["--d" as string]: "60ms" }}>
            Accounts
          </h1>
          <p className="muted max-w-2xl">
            Who can sign in to this website: the replay and the courts (START / STOP, the games, the calls). Staff are
            the referees. A player without an email signs in with the name.
          </p>
        </div>
        {admin ? <AccountsAdmin /> : <p className="alert rounded-xl px-3 py-2 inline-block">Only an admin can see the accounts.</p>}
      </div>
    </div>
  );
}
