import type { Metadata, Viewport } from "next";
import { Bebas_Neue, Fira_Sans_Extra_Condensed, Inter } from "next/font/google";
import { AutoReload } from "@/components/auto-reload";
import { I18nProvider } from "@/lib/i18n/client";
import { getT } from "@/lib/i18n/server";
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

const staticMetadata: Metadata = {
  manifest: "/manifest.webmanifest",
  // "Add to Home Screen" on an iPad or iPhone opens the site full screen,
  // without the browser chrome, which is what a courtside tablet wants.
  appleWebApp: { capable: true, statusBarStyle: "black-translucent", title: "PCB VAR" },
  icons: { icon: "/icon-192.png", apple: "/apple-icon.png" },
};

// The title and description follow the visitor's language (lib/i18n); the brand part of a page title stays.
export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return {
    title: { default: t("meta.title"), template: "%s · Padel Center Baku VAR" },
    description: t("meta.desc"),
    ...staticMetadata,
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

/** Reads the visitor's language on the server (the `padel_lang` cookie, else Accept-Language, lib/i18n/server.ts):
 *  `<html lang>` and every client component start in it, so there is no flash and no hydration mismatch. */
export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { lang } = await getT();
  return (
    <html lang={lang} className={`${display.variable} ${sans.variable} ${condensed.variable}`}>
      <body className="min-h-dvh">
        <I18nProvider lang={lang}>
          <AutoReload />
          {children}
        </I18nProvider>
      </body>
    </html>
  );
}
