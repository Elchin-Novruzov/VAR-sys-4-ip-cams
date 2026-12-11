import type { Metadata, Viewport } from "next";
import { Bebas_Neue, Inter } from "next/font/google";
import { AutoReload } from "@/components/auto-reload";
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

export const metadata: Metadata = {
  title: { default: "VAR Replay · Padel Center Baku", template: "%s · Padel Center Baku VAR" },
  description: "Padel Center Baku court replay: rewind, slow motion, zoom, save the moment.",
  manifest: "/manifest.webmanifest",
  // "Add to Home Screen" on an iPad or iPhone opens the site full screen,
  // without the browser chrome, which is what a courtside tablet wants.
  appleWebApp: { capable: true, statusBarStyle: "black-translucent", title: "PCB VAR" },
  icons: { icon: "/icon-192.png", apple: "/apple-icon.png" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#080908",
  colorScheme: "dark",
  // No maximumScale: pinch zoom on the page itself must stay possible.
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${sans.variable}`}>
      <body className="min-h-dvh">
        <AutoReload />
        {children}
      </body>
    </html>
  );
}
