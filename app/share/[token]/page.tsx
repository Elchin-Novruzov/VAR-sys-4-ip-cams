import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { ArrowUpRight } from "lucide-react";
import { getClipByToken, serializeClips } from "@/lib/clips";
import { clubMode } from "@/lib/club-mode";
import { fromOutside } from "@/lib/entrance";
import { ClipPlayers } from "@/components/clip-players";
import { SiteModeProvider } from "@/components/site-mode";
import { Logo } from "@/components/logo";
import { LangSwitch } from "@/components/lang-switch";
import { getT } from "@/lib/i18n/server";
import { ownClub } from "@/lib/own-club";
import "@/components/clip-card.css";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("share.title") };
}

/** Public page for a saved moment. The token is the only credential, so the
 *  page reveals nothing but that one clip. */
export default async function SharePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  // a database that is down or slow is not a broken link: the page says so, instead of Next's error screen
  const [clip, t] = await Promise.all([
    getClipByToken(token).catch((e) => {
      console.error("share: clip not loaded", e);
      return undefined;
    }),
    getT(),
  ]);
  if (clip === null) notFound();
  const s = clip ? (await serializeClips([clip]))[0] : null;
  const club = clubMode();
  const own = ownClub();
  // who saved it is the club's business, not the link's (the clip goes into the page's data whole)
  if (s) s.createdBy = "";
  // outside the club two of its angles at a time (lib/entrance.ts)
  const outside = club && fromOutside(await headers()) ? { outside: true as const } : null;
  const players = s && <ClipPlayers clip={s} fileBase={`/api/clips/shared/${s.shareToken}/file`} />;
  return (
    <main className="stage min-h-dvh flex flex-col">
      <header
        className="app-header relative h-14 shrink-0 flex items-center gap-3 px-4"
        style={{ paddingTop: "env(safe-area-inset-top)", boxSizing: "content-box" }}
      >
        <Logo height={30} />
        <span className="brand-tag display text-[0.95rem] leading-none px-2 pt-[0.2rem] pb-[0.1rem]">VAR</span>
        {club ? (
          // (really gone on a phone, where the Russian words made the page wider than the screen)
          <span className="ml-auto">
            <span className="pill pill-quiet max-[420px]:hidden!">{t("share.title")}</span>
          </span>
        ) : (
          <span className="ml-auto pill pill-quiet max-[420px]:hidden!">{t("share.title")}</span>
        )}
        {/* anyone with the link may be a guest of the club: the language is theirs to choose here too */}
        <LangSwitch className="max-[420px]:ml-auto" />
      </header>
      {/* (the header scrolls away here: nothing stays above the pictures) */}
      <div className="flex-1 [--chrome-top:0px]">
        {s ? (
          club ? <SiteModeProvider value={{ club, screen: null, shareBase: null, wifiOnly: false, align: false, ...outside }}>{players}</SiteModeProvider> : players
        ) : (
          <div className="min-h-[50vh] grid place-content-center justify-items-center gap-4 px-6 text-center">
            <p className="muted">{t("er.clip")}</p>
            <a href={`/share/${encodeURIComponent(token)}`} className="btn btn-ghost">
              {t("er.retry")}
            </a>
          </div>
        )}
      </div>
      <footer className="flex flex-wrap items-center justify-between gap-3 px-4 py-5 text-sm muted border-t border-[var(--line)]">
        <span>{t(own.first ? "share.footer" : "share.footerAny", { club: own.name })}</span>
        {own.first && (
          <a href="https://padelcenter.az/" className="btn btn-ghost !min-h-9 !px-3 text-sm" target="_blank" rel="noopener">
            padelcenter.az
            <ArrowUpRight className="icon" aria-hidden />
          </a>
        )}
      </footer>
    </main>
  );
}
