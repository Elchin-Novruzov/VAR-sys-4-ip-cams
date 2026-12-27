"use client";

import { useEffect, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Activity, CirclePlay, History, Radio } from "lucide-react";
import { useT } from "@/lib/i18n/client";
import { courtHeaders } from "@/lib/court-screen";
import { courtNow, hhmm, type CourtNow, type PcSaid } from "@/lib/court-state";
import { teamName } from "@/lib/team-name";
import { useCourtSite, useSiteMode } from "./site-mode";
import "./court-card.css";

/** The parts of the courts page that change while it is open. */

// one shared one-second clock for every LiveClock on the page
const second = {
  subscribe(cb: () => void) {
    const id = setInterval(cb, 1000);
    return () => clearInterval(id);
  },
  now: () => Math.floor(Date.now() / 1000),
};

const BAKU = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Baku",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

/** The court's own clock (Baku time), ticking. Empty on the server: the
 *  server's second is not the viewer's. */
export function LiveClock({ className = "" }: { className?: string }) {
  const s = useSyncExternalStore(second.subscribe, second.now, () => null);
  return (
    <span className={`tabular-nums ${className}`} suppressHydrationWarning>
      {s === null ? "--:--:--" : BAKU.format(s * 1000)}
    </span>
  );
}

/** The court computer behind /court (the court website's own API), asked once for every card on the page. */
type CourtPc =
  | { kind: "asking" }
  | { kind: "none" } // no court computer for this visitor: no /court part here, or it does not know this session
  | { kind: "down" }
  | { kind: "ok"; said: PcSaid; score: Score | null };

type Score = { names?: Record<"A" | "B", string>; sets?: number[][]; games: number[]; points: string[]; winner?: string | null; points_played?: number };

const ASKING: CourtPc = { kind: "asking" };
let pc: CourtPc = ASKING;
const watchers = new Set<() => void>();
let again: ReturnType<typeof setTimeout> | undefined;

const ask = (url: string) => fetch(url, { headers: courtHeaders(), cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(8000) });

async function askPc(): Promise<CourtPc> {
  try {
    // (manual: where the site has no /court part the request is redirected to a page, which is not an answer)
    const res = await ask("/court/api/courts");
    if (res.type === "opaqueredirect" || [401, 403, 404].includes(res.status)) return { kind: "none" };
    if (!res.ok) return { kind: "down" };
    if (!res.headers.get("content-type")?.includes("json")) return { kind: "none" };
    const said = (await res.json()) as PcSaid;
    // (the card can do without the score)
    const score = said.status?.phase === "recording" ? await ask("/court/api/score").then((r) => (r.ok ? r.json() : null)).catch(() => null) : null;
    return { kind: "ok", said, score: score?.score ?? null };
  } catch {
    return { kind: "down" };
  }
}

async function poll() {
  clearTimeout(again);
  if (!watchers.size) return;
  if (pc === ASKING || document.visibilityState === "visible") {
    pc = await askPc();
    watchers.forEach((f) => f());
  }
  clearTimeout(again);
  if (watchers.size) again = setTimeout(poll, pc.kind === "none" ? 60_000 : 15_000);
}

const courtPc = {
  subscribe(cb: () => void) {
    watchers.add(cb);
    if (watchers.size === 1) void poll();
    return () => {
      watchers.delete(cb);
      if (!watchers.size) clearTimeout(again);
    };
  },
  now: () => pc,
};

type Of = {
  court: { slug: string; name: string };
  /** every court of this site: who is who is worked out from all of them (lib/court-state.ts) */
  all: { slug: string; name: string }[];
  /** the court the court computer serves when nothing says so (COURT_PC_COURT, else court1) */
  fallback: string;
};

function useNow({ court, all, fallback }: Of): { now: CourtNow | "asking" | "down" | null; score: Score | null } {
  const s = useSyncExternalStore(courtPc.subscribe, courtPc.now, () => ASKING);
  if (s.kind === "asking") return { now: "asking", score: null };
  if (s.kind === "none") return { now: null, score: null };
  // (which court a silent computer has is known for the fallback only)
  if (s.kind === "down") return { now: court.slug === fallback ? "down" : null, score: null };
  return { now: courtNow(s.said, court, all, fallback), score: s.score };
}

/** Free, or how long it is taken: over the drawing of the court. */
export function CourtState(p: Of) {
  const t = useT();
  const { now } = useNow(p);
  if (!now || typeof now === "string") return null;
  const plays = now.kind === "plays";
  return (
    <span className={`cc-state ${plays ? "is-taken" : ""}`}>
      <span className="dot" aria-hidden />
      {!plays ? t("cr.free") : now.until ? t("cr.until", { at: hhmm(now.until) }) : t("cr.playing")}
    </span>
  );
}

/** What one comes to a court for: the game (start it, or go to it, on the court website), its live picture, the replay. Lime is START where a game
 *  can start, else the replay: a taken court's, or that of a court no court website serves. */
export function CourtKeys({ replay, live, onAir, ...p }: Of & { replay: string | null; live: string | null; onAir: boolean }) {
  const t = useT();
  const site = useCourtSite();
  const { kiosk, screen } = useSiteMode();
  const { now, score } = useNow(p);
  const at = now && typeof now === "object" ? now : null;
  // a court's own screen starts, and goes to, the game of its own court only
  const to = at && at.kind !== "waits" ? (at.kind === "free" ? at.start : at.page) : null;
  const go = to !== null && (!kiosk || to === `court/${kiosk}`) ? `${site}/#/${to}` : null;
  const start = at?.kind === "free" && go;
  const lime = now === "asking" || at?.kind === "waits" || start || (kiosk && screen !== p.court.slug) ? "btn-ghost" : "btn-accent";
  return (
    <>
      {at?.kind === "plays" && score && <ScoreLine score={score} />}
      {/* the same height while asking, so the card does not jump when the answer comes */}
      {now === "asking" && <div className="cc-go" aria-hidden />}
      {now === "down" && <p className="cc-wait">{t("cr.noPc")}</p>}
      {go && (
        // (a plain link: /court is the court computer's own site, not a page of this one)
        <a href={go} className={`btn cc-go ${start ? "btn-accent" : "btn-ghost"}`}>
          {start ? <CirclePlay className="icon" aria-hidden /> : <Activity className="icon" aria-hidden />}
          {t(start ? "cr.start" : "cr.openGame")}
        </a>
      )}
      {at?.kind === "waits" && (
        <p className="cc-wait">
          {at.until ? t("cr.canAt", { at: hhmm(at.until) }) : t("cr.canAfter", { court: at.game })}
          {at.until && at.game && <small>{t("cr.after", { court: at.game })}</small>}
        </p>
      )}
      <div className="cc-keys">
        {live && (
          <Link href={live} prefetch={false} className="btn btn-ghost">
            <Radio className="icon" aria-hidden style={{ color: onAir ? "var(--accent)" : undefined }} />
            {t("courts.btnLive")}
          </Link>
        )}
        {replay && (
          <Link href={replay} prefetch={false} className={`btn ${lime}`}>
            <History className="icon" aria-hidden />
            {t("courts.btnReplay")}
          </Link>
        )}
      </div>
    </>
  );
}

function ScoreLine({ score }: { score: Score }) {
  const t = useT();
  const name = (team: "A" | "B") => teamName(score.names?.[team], team, t);
  if (score.winner === "A" || score.winner === "B") return <p className="cc-score is-won">{t("score.wins", { team: name(score.winner) })}</p>;
  return (
    <div className="cc-score">
      <span className="cc-a">{name("A")}</span>
      <b>
        {score.points[0]}–{score.points[1]}
        <small>
          {score.sets?.map((s) => `${s[0]}–${s[1]} · `)}
          {t("score.games")} {score.games[0]}–{score.games[1]}
        </small>
      </b>
      <span className="cc-b">{name("B")}</span>
    </div>
  );
}

/** Asks the server for the page again while it is on screen: a court waiting for its first camera opens by itself. */
export function RefreshWhileVisible({ seconds }: { seconds: number }) {
  const router = useRouter();
  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, seconds * 1000);
    return () => clearInterval(id);
  }, [router, seconds]);
  return null;
}
