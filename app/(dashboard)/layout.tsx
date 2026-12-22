import Link from "next/link";
import { cookies } from "next/headers";
import { auth, signOut } from "@/auth";
import { getCourts } from "@/lib/courts";
import { Ball, Logo } from "@/components/brand";
import { LangSwitch } from "@/components/lang-switch";
import { getT } from "@/lib/i18n/server";
import { COURT_COOKIE, pickCourt } from "@/lib/last-court";
// CSS only: the motion library stays on the brand pages and never loads with the replay or live page
import { NavLinks, SkipLinks, type SiteRole } from "@/components/nav-links";
import { SessionWatch } from "@/components/session-watch";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const [session, courts, t] = await Promise.all([auth(), getCourts(), getT()]);
  // Replay and Cameras open a court directly: the only one, else the one last opened (the court pages' tabs use the
  // page's own court; this is for the pages that have none: Courts, Clips, Accounts, the court website), else a chooser
  const slugs = courts.map((c) => c.slug);
  const only = pickCourt(slugs, (await cookies()).get(COURT_COOKIE)?.value);
  const role = (session?.user?.role ?? "staff") as SiteRole;

  async function logout() {
    "use server";
    await signOut({ redirectTo: "/login" });
  }

  const brand = (
    <>
      {/* the ball alone below a landscape tablet: the menu needs the room */}
      <Ball size={30} className="lg:hidden" />
      <Logo height={30} className="hidden lg:block" />
      {/* from 440 px: at 412 it pushed "Canlı oyun" under itself */}
      <span className="brand-tag hidden min-[440px]:inline-block display text-[0.95rem] leading-none px-2 pt-[0.2rem] pb-[0.1rem]">
        VAR
      </span>
    </>
  );
  const brandClass = "flex items-center justify-center gap-2.5 shrink-0 min-h-10 min-w-10";

  return (
    <div className="min-h-dvh flex flex-col">
      <SkipLinks />
      {/* the bar's height plus the status bar when the site runs full screen
          from the home screen (env(safe-area-inset-top), --chrome-top) */}
      <header
        className="app-header sticky top-0 z-20 flex items-center gap-2 xl:gap-4 px-3 sm:px-5 max-[379px]:gap-1.5 max-[379px]:px-2"
        style={{ height: "var(--chrome-top)", paddingTop: "var(--safe-top)" }}
      >
        {/* no prefetch on the header's links (here, the tabs, Accounts): while the replay and live pages start
            their players, Next 16 prefetched every page they link to, 10-16 requests (measured 2026-12-10).
            A player's home is the court page, not the control room (the court pages' logo goes there too) */}
        {role === "player" ? (
          <a href="/court/#/court" className={brandClass} aria-label={t("hdr.home")}>
            {brand}
          </a>
        ) : (
          <Link href="/courts" prefetch={false} className={brandClass} aria-label={t("hdr.home")}>
            {brand}
          </Link>
        )}
        <span className="hidden lg:block h-6 w-px bg-[var(--line)]" aria-hidden />
        <NavLinks
          replayHref={only ? `/courts/${only}` : "/replay"}
          liveHref={only ? `/courts/${only}/live` : "/cameras"}
          courts={slugs}
          role={role}
          name={session?.user?.name || session?.user?.email || ""}
          email={session?.user?.email ?? ""}
          signOut={logout}
        >
          <LangSwitch />
        </NavLinks>
      </header>
      <SessionWatch />
      <main id="main" tabIndex={-1} className="flex-1 min-w-0">
        {children}
      </main>
    </div>
  );
}
