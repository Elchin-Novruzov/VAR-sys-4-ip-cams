import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { auth, signOut } from "@/auth";
import { getCourts } from "@/lib/courts";
import { LangSwitch } from "@/components/lang-switch";
import { Logo, Mark } from "@/components/logo";
import { getT } from "@/lib/i18n/server";
import { COURT_COOKIE, pickCourt } from "@/lib/last-court";
import { clubMode } from "@/lib/club-mode";
import { SCREEN_COOKIE, screenSlug } from "@/lib/court-screen";
import { ownClub } from "@/lib/own-club";
import { fromOutside } from "@/lib/entrance";
import { shareBase } from "@/lib/share-link";
import type { SessionRole } from "@/lib/types";
// CSS only: the motion library stays on the brand pages and never loads with the replay or live page
import { NavLinks, SkipLinks } from "@/components/nav-links";
import { SessionWatch } from "@/components/session-watch";
import { PageBack } from "@/components/page-back";
import { ScreenBar } from "@/components/screen-bar";
import { SiteModeProvider, type SiteMode } from "@/components/site-mode";

/** Installed as an app from here, the court's own touch screen is the game's website, over the whole glass (court_web club.py manifest): one app, whichever
 *  of the two sites it was on at that moment. */
export async function generateMetadata(): Promise<Metadata> {
  const role = (await auth())?.user?.role;
  return role === "screen" ? { manifest: "/court/static/manifest.json?screen=1" } : {};
}

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const [session, courts, t] = await Promise.all([auth(), getCourts(), getT()]);
  // Replay and Cameras open a court directly: the only one, else the one last opened (the court pages' tabs use the
  // page's own court; this is for the pages that have none: Courts, Clips, Accounts, the court website), else a chooser
  const slugs = courts.map((c) => c.slug);
  const jar = await cookies();
  const last = jar.get(COURT_COOKIE)?.value;
  const only = pickCourt(slugs, last);
  // (a session that does not say its role is the lowest one, auth.ts)
  const role: SessionRole = session?.user?.role ?? "player";
  // on a court's own computer: no accounts page, one sign-in for both websites, links that may need the club's Wi-Fi
  const club = clubMode();
  // a court's own screen on our server: signed in with its court's account (role "screen"), or like anybody, and its browser says so (the court website
  // keeps this court in COURT_COOKIE there). The browser also says what the court website calls its court
  const kiosk = club ? null : screenSlug(jar.get(SCREEN_COOKIE)?.value);
  const from = await headers();
  const share = await shareBase(from, club);
  const mode: SiteMode = {
    club,
    screen: role === "screen" ? session?.user?.court || "-" : kiosk ? (last && slugs.includes(last) ? last : "-") : null,
    ...(kiosk ? { kiosk } : null),
    shareBase: share.base,
    wifiOnly: share.wifiOnly,
    align: !club || role === "admin" || role === "staff",
    ...(role === "admin" || role === "staff" ? { staff: true as const } : null),
    ...(fromOutside(from) ? { outside: true as const } : null),
    ...(session?.user?.home ? { home: session.user.home } : null),
    ...(role === "screen" || kiosk ? null : { courts: courts.map((c) => ({ slug: c.slug, name: c.name })) }),
  };

  async function logout() {
    "use server";
    await signOut({ redirectTo: clubMode() ? "/court/" : "/login" });
  }

  // the court's own touch screen: no menu, one large way back to the game
  if (role === "screen" || kiosk) {
    return (
      <SiteModeProvider value={mode}>
        <div className="screen-frame club-site min-h-dvh flex flex-col" data-kiosk={kiosk ?? undefined}>
          <ScreenBar>
            <Logo height={34} />
          </ScreenBar>
          <SessionWatch />
          <main id="main" tabIndex={-1} className="flex-1 min-w-0">
            {children}
          </main>
        </div>
      </SiteModeProvider>
    );
  }

  const brand = (
    <>
      {/* the ball alone below a landscape tablet: the menu needs the room */}
      <Mark size={30} className="lg:hidden" />
      <Logo height={30} className="hidden lg:block" />
      {/* from 440 px: at 412 it pushed "Canlı oyun" under itself */}
      <span className="brand-tag hidden min-[440px]:inline-block display text-[0.95rem] leading-none px-2 pt-[0.2rem] pb-[0.1rem]">
        VAR
      </span>
    </>
  );
  const brandClass = "flex items-center justify-center gap-2.5 shrink-0 min-h-10 min-w-10";
  const home = t("hdr.home", { club: ownClub().name });
  // a club without line cameras has no Highlights either: they are made from the calls
  const noCalls = courts.length > 0 && courts.every((c) => c.calls === false);

  return (
    <SiteModeProvider value={mode}>
      <div className={club ? "club-site min-h-dvh flex flex-col" : "min-h-dvh flex flex-col"}>
        <SkipLinks />
        {/* the bar's height plus the status bar when the site runs full screen
            from the home screen (env(safe-area-inset-top), --chrome-top) */}
        <header
          className="app-header sticky top-0 z-20 flex items-center gap-2 xl:gap-4 px-3 sm:px-5 max-[379px]:gap-1.5 max-[379px]:px-2"
          style={{ height: "var(--chrome-top)", paddingTop: "var(--safe-top)" }}
        >
          {/* no prefetch on the header's links (here, the tabs, Accounts): while the replay and live pages start
              their players, Next 16 prefetched every page they link to, 10-16 requests (measured 2026-12-10).
              The logo leads to the court page, as on the court website (2026-12-27: it led to three different places) */}
          <a href={`${mode.home ?? "/court"}/#/court`} className={brandClass} aria-label={home}>
            {brand}
          </a>
          <span className="hidden lg:block h-6 w-px bg-[var(--line)]" aria-hidden />
          <NavLinks
            replayHref={only ? `/courts/${only}` : "/replay"}
            liveHref={only ? `/courts/${only}/live` : "/cameras"}
            courts={slugs}
            role={role}
            name={session?.user?.name || session?.user?.email || ""}
            email={session?.user?.email ?? ""}
            signOut={logout}
            club={club}
            {...(noCalls ? { noCalls } : null)}
          >
            <LangSwitch />
          </NavLinks>
        </header>
        <SessionWatch />
        <main id="main" tabIndex={-1} className="flex-1 min-w-0">
          <PageBack />
          {children}
        </main>
      </div>
    </SiteModeProvider>
  );
}
