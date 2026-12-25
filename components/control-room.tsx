"use client";

import { useEffect, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { CirclePlay } from "lucide-react";
import { useT } from "@/lib/i18n/client";
import { useCourtSite } from "./site-mode";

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
  | { kind: "ok"; slugs: string[]; running: boolean; varCourt: string | null };

const ASKING: CourtPc = { kind: "asking" };
let pc: CourtPc = ASKING;
const watchers = new Set<() => void>();
let again: ReturnType<typeof setTimeout> | undefined;

async function askPc(): Promise<CourtPc> {
  try {
    // (manual: where the site has no /court part the request is redirected to a page, which is not an answer)
    const res = await fetch("/court/api/courts", { cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(8000) });
    if (res.type === "opaqueredirect" || [401, 403, 404].includes(res.status)) return { kind: "none" };
    if (!res.ok) return { kind: "down" };
    if (!res.headers.get("content-type")?.includes("json")) return { kind: "none" };
    const data = (await res.json()) as { courts?: { slug: string }[]; status?: { phase?: string; var_url?: string | null } };
    return {
      kind: "ok",
      slugs: (data.courts ?? []).map((c) => c.slug),
      running: ["preparing", "starting", "recording", "stopping"].includes(data.status?.phase ?? ""),
      // while a game records to this site the court computer says which court it is (".../courts/court1/live")
      varCourt: /\/courts\/([^/]+)\/live$/.exec(data.status?.var_url ?? "")?.[1] ?? null,
    };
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

/** On the card of the court the court computer serves: START (that court's START page), or the running game.
 *  `fallback` is the court it serves when no game says so (COURT_PC_COURT, else court1). */
export function CourtPcLink({ court, fallback }: { court: string; fallback: string }) {
  const t = useT();
  const site = useCourtSite();
  const s = useSyncExternalStore(courtPc.subscribe, courtPc.now, () => ASKING);
  if (s.kind === "none" || court !== ((s.kind === "ok" && s.varCourt) || fallback)) return null;
  // the same height while asking, so the card does not jump when the answer comes
  if (s.kind === "asking") return <div className="col-span-2 min-h-11" aria-hidden />;
  if (s.kind === "down") return <p className="col-span-2 min-h-11 grid place-items-center text-center text-sm muted">{t("cr.noPc")}</p>;
  const href = `${site}/#/${s.running ? "live" : s.slugs.length === 1 ? `court/${encodeURIComponent(s.slugs[0])}` : ""}`;
  return (
    // (a plain link: /court is the court computer's own site, not a page of this one)
    <a href={href} className="btn btn-ghost col-span-2">
      {s.running ? <span className="dot live" aria-hidden /> : <CirclePlay className="icon text-[var(--accent)]" aria-hidden />}
      {t(s.running ? "cr.openGame" : "cr.start")}
    </a>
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
