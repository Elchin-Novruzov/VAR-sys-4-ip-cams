/**
 * The points of a game somebody touched in on a screen, for the replay of a court without line cameras (2026-12-26): no camera gives a point there, so
 * nothing on this site knew where the last rally began. The court website knows every touch (GET /court/api/points, at this same address).
 *
 * Pure: the page asks (components/easy-deck.tsx useRallies), scripts/checks/easy-replay-check.ts tries it.
 */
import { tapBegin, TAP_LATE_MS } from "./game-moments";

/** A rally one can watch again: from its first stroke, as near as it is known, to the moment it was given. */
export type Rally = { key: string; from: number; at: number; team?: "A" | "B"; score: string; ended: "game" | "set" | "match" | null };

type Said = {
  t_go?: number | null;
  mode?: string | null;
  replay?: { page?: string | null } | null;
  points?: { n?: number; id?: string; t?: number; team?: string; ended?: string | null; after?: { sets?: number[][]; games?: number[]; points?: unknown[] } }[];
};

/** The score after a point as it is said: "30–15", and what a game or a set ended with ("3–2"). */
function scoreOf(p: NonNullable<Said["points"]>[number]): string {
  const a = p.after ?? {};
  const pair = p.ended === "set" || p.ended === "match" ? a.sets?.at(-1) : p.ended === "game" ? a.games : a.points;
  return pair && pair.length === 2 ? pair.join("–") : "";
}

/** The court computer's answer as rallies, the oldest first. */
export function touchedRallies(said: Said | null | undefined): Rally[] {
  let before = said?.t_go ? said.t_go * 1000 : -Infinity;
  return (said?.points ?? []).flatMap((p) => {
    if (typeof p.t !== "number" || !Number.isFinite(p.t)) return [];
    const at = Math.round(p.t * 1000);
    const from = tapBegin(at, before);
    before = at - TAP_LATE_MS;
    const ended = p.ended === "game" || p.ended === "set" || p.ended === "match" ? p.ended : null;
    return [{ key: `${p.id ?? p.n ?? at}`, from, at, ...(p.team === "A" || p.team === "B" ? { team: p.team } : null), score: scoreOf(p), ended }];
  });
}

/** The VAR court a game's points belong to, as its own link into this replay says (".../courts/court3?at="); null: it does not say. */
export function courtOf(said: Said | null | undefined): string | null {
  return /\/courts\/([a-z0-9][a-z0-9_-]*)/i.exec(said?.replay?.page ?? "")?.[1] ?? null;
}

/** What "Last rally again" plays: the rally somebody chose, else the one this replay was opened on, else the newest one that is given (and recorded:
 *  not before `oldest`), else the stretch the page began with. */
export function rallyAgain(o: {
  chosen: Rally | null;
  opened: { from: number; to: number } | null;
  /** The page was opened on one moment, not simply "now". */
  exact: boolean;
  rallies: Rally[];
  oldest: number | null;
}): { from: number; to: number; rally: Rally | null } | null {
  if (o.chosen) return { from: o.chosen.from, to: o.chosen.at, rally: o.chosen };
  const near = (x: { from: number; to: number }) => o.rallies.find((r) => r.at > x.from && r.at <= x.to + 3000 && r.from <= x.from + 3000) ?? null;
  if (o.opened && o.exact) return { ...o.opened, rally: near(o.opened) };
  const last = o.rallies.at(-1);
  if (last && (o.oldest === null || last.from >= o.oldest)) return { from: last.from, to: last.at, rally: last };
  return o.opened ? { ...o.opened, rally: null } : null;
}
