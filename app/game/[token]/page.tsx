import type { Metadata } from "next";
import { clubMode } from "@/lib/club-mode";
import { describeGame, gameByToken } from "@/lib/games";
import { getT } from "@/lib/i18n/server";
import { ownClub } from "@/lib/own-club";
import { GameVideosPage } from "@/components/game-videos";
import { LangSwitch } from "@/components/lang-switch";
import { Logo } from "@/components/logo";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  // (who has the link has the videos: no search engine)
  return { title: (await getT())("gm.title"), robots: { index: false, follow: false } };
}

/** The videos of one game, for the people who played it: the QR code on the court's screen opens this page. The token
 *  is the only key, so the page says nothing but this game. */
export default async function GamePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const t = await getT();
  const kept = await gameByToken(token);
  const game = kept && (await describeGame(kept));
  const own = ownClub();
  return (
    <main className="stage min-h-dvh flex flex-col">
      <header className="app-header relative h-14 shrink-0 flex items-center gap-3 px-4" style={{ paddingTop: "env(safe-area-inset-top)", boxSizing: "content-box" }}>
        <Logo height={30} />
        <span className="ml-auto flex">
          <LangSwitch />
        </span>
      </header>
      {game?.cameras.length ? (
        <GameVideosPage game={game} club={clubMode()} />
      ) : (
        <div className="flex-1 grid place-content-center gap-3 px-6 py-16 text-center">
          <h1 className="display text-3xl">{t(game ? "gm.soon" : "gm.gone")}</h1>
          {!game && <p className="muted">{t("gm.goneWhy")}</p>}
        </div>
      )}
      <footer className="px-4 py-5 text-sm muted border-t border-[var(--line)]">{t(own.first ? "share.footer" : "share.footerAny", { club: own.name })}</footer>
    </main>
  );
}
