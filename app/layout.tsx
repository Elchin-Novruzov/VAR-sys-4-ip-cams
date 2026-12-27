import type { Metadata, Viewport } from "next";
import { Bebas_Neue, Fira_Sans_Extra_Condensed, Inter } from "next/font/google";
import { AutoReload } from "@/components/auto-reload";
import { ClubLookProvider } from "@/components/club-look";
import { clubMode } from "@/lib/club-mode";
import { SCREEN_SCRIPT } from "@/lib/court-screen";
import { I18nProvider } from "@/lib/i18n/client";
import { getT } from "@/lib/i18n/server";
import { ownClub } from "@/lib/own-club";
import "./globals.css";

// The club's own faces (padelcenter.az): Bebas Neue for headings, Inter for
// text. next/font downloads them at build time and serves them from this
// site, so a courtside tablet never waits on Google.
// `subsets` only chooses what is PRELOADED (next/font's google loader keeps every
// subset's @font-face with its unicode-range and self-hosts all the files). So
// latin-ext (Azerbaijani ə ş ğ İ) still loads, on demand, the moment such a
// letter is on screen; it just no longer goes out at top priority on every cold
// open ahead of the scripts and the video: 85 KB of Inter + 6 KB of Bebas Neue
// (measured 2026-12-10). The plain Latin files stay preloaded.
const display = Bebas_Neue({ weight: "400", subsets: ["latin"], variable: "--font-bebas", display: "swap" });
const sans = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
// Russian and Azerbaijani headings and menu (2026-12-22): Bebas has no Cyrillic and no capital Ə, so those
// words were drawn by a wide stand-in Arial ("ПУЛЬТ" thin, "TəKRAR" with a small ə). Fira Sans Extra Condensed
// 600, as the court website does; `--display` switches to it for :lang(ru) / :lang(az) (globals.css). Not
// preloaded: an English page never fetches it.
const condensed = Fira_Sans_Extra_Condensed({
  weight: "600",
  subsets: ["latin", "latin-ext", "cyrillic"],
  variable: "--font-fira",
  display: "swap",
  preload: false,
});

// The title and description follow the visitor's language (lib/i18n); the brand part of a page title stays.
export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  const { name: club, first, badge } = ownClub();
  return {
    title: { default: t("meta.title", { club }), template: `%s · ${club} VAR` },
    description: t(first ? "meta.desc" : "meta.descAny", { club }),
    manifest: "/manifest.webmanifest",
    // "Add to Home Screen" on an iPad or iPhone opens the site full screen,
    // without the browser chrome, which is what a courtside tablet wants.
    appleWebApp: { capable: true, statusBarStyle: "black-translucent", title: first ? "PCB VAR" : "VAR Replay" },
    icons: first ? { icon: "/icon-192.png", apple: "/apple-icon.png" } : badge ? { icon: badge.src, apple: badge.src } : { icon: "/brand/ball-plain.svg" },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#080908",
  colorScheme: "dark",
  // No maximumScale: pinch zoom on the page itself must stay possible.
};

/** Safari before 16.4 cannot read this site's scripts (an iPhone 7 ends at iOS 15): the page stood at "Loading…" for ever, and the court website, whose
 *  players come here for the replay, works there. The first of these two does not run where it cannot be read, and the second one then shows the words. (A
 *  shared clip is only a video, it plays there too.) */
const READS = "(function(){class A{static{}}window.readsUs=1})()";
const TOO_OLD = "window.readsUs||location.pathname.indexOf('/share/')===0||(document.getElementById('too-old').hidden=false)";

/** Reads the visitor's language on the server (the `padel_lang` cookie, else Accept-Language, lib/i18n/server.ts):
 *  `<html lang>` and every client component start in it, so there is no flash and no hydration mismatch. */
export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const t = await getT();
  const { lang } = t;
  const { name, logo, first } = ownClub();
  return (
    <html lang={lang} className={`${display.variable} ${sans.variable} ${condensed.variable}`}>
      <body className="min-h-dvh">
        <p id="too-old" hidden style={{ position: "fixed", left: 0, right: 0, bottom: 0, zIndex: 300, padding: "14px 16px", background: "var(--danger-bg)", color: "var(--danger-text)" }}>{t("c.tooOld")}</p>
        {/* a court's own screen on our server is known by its browser only (lib/court-screen.ts) */}
        {!clubMode() && <script dangerouslySetInnerHTML={{ __html: SCREEN_SCRIPT }} />}
        <script dangerouslySetInnerHTML={{ __html: READS }} />
        <script dangerouslySetInnerHTML={{ __html: TOO_OLD }} />
        <I18nProvider lang={lang}>
          <AutoReload />
          <ClubLookProvider value={{ name, logo, plainBall: !first }}>{children}</ClubLookProvider>
        </I18nProvider>
      </body>
    </html>
  );
}
