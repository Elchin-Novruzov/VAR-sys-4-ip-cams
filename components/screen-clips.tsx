"use client";

import { useEffect, useState, type ReactNode } from "react";
import { courtHeaders } from "@/lib/court-screen";
import { courtOf } from "@/lib/touched-points";

/** The clips on a court's own screen: those of the game that is on, or that has just ended there. The server gave this court's last hours
 *  (lib/clips.ts screenClips); when the game began only the court website knows, at this same address. Without its answer the hours stand. */
export function ScreenClips({ court, clips, none }: { court: string; clips: { id: string; at: number; card: ReactNode }[]; none: ReactNode }) {
  const [since, setSince] = useState<number | null>(null);
  useEffect(() => {
    const gone = new AbortController();
    const late = setTimeout(() => setSince((s) => s ?? 0), 2500);
    fetch("/court/api/points", { headers: courtHeaders(), cache: "no-store", credentials: "same-origin", redirect: "manual", signal: gone.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((said) => {
        const at = courtOf(said);
        setSince(said?.t_go && (!at || at === court) ? said.t_go * 1000 : 0);
      })
      .catch(() => !gone.signal.aborted && setSince(0));
    return () => {
      clearTimeout(late);
      gone.abort();
    };
  }, [court]);
  const mine = clips.filter((c) => since === null || c.at >= since);
  // (not known yet: nobody sees the group before for a blink)
  if (since === null && clips.length) return <div className="min-h-[50vh]" aria-busy />;
  return mine.length ? <ul className="clip-grid">{mine.map((c) => <li key={c.id} className="rise">{c.card}</li>)}</ul> : none;
}
