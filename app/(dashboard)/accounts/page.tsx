import type { Metadata } from "next";
import { auth } from "@/auth";
import { adminById } from "@/lib/accounts";
import { isDbConfigured } from "@/lib/mongodb";
import { AccountsAdmin } from "@/components/accounts-admin";
import { getT } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("acc.title") };
}

/** The website's accounts (2026-12-09, one website): one login for the VAR part and the court part (/court).
 *  Admins only, the role read again from the database. The court PC's own accounts stay for its club network. */
export default async function AccountsPage() {
  const [session, t] = await Promise.all([auth(), getT()]);
  // no database (the practice and test sites), or the test login (auth.ts devLogin, not in any database): there is
  // no account store to show, which is not the same as not being an admin
  const store = isDbConfigured() && session?.user?.id !== "dev";
  const admin = store ? await adminById(session?.user?.id) : null;
  return (
    <div className="stage min-h-[calc(100dvh-var(--chrome-top))]">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-10 space-y-6 sm:space-y-8">
        <div className="space-y-2">
          <h1 className="display text-5xl sm:text-6xl rise">
            {t("acc.title")}
          </h1>
          <p className="muted max-w-2xl">{t("acc.lead")}</p>
        </div>
        {!store ? (
          <p className="muted">{t("acc.noDb")}</p>
        ) : admin ? (
          <AccountsAdmin />
        ) : (
          <p className="alert rounded-xl px-3 py-2 inline-block">{t("acc.adminOnly")}</p>
        )}
      </div>
    </div>
  );
}
