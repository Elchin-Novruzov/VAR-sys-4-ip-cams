import { courtHeaders } from "./court-screen";

/**
 * What the replay page keeps in the browser: the moments marked on a court, the timeline put away, the 120 fps view
 * switched off. In somebody's own browser it is his, for good. The court's own touch screen is everybody's: there it
 * belongs to one game, and the next group finds a page that nobody has marked or changed (2026-12-24: "next" jumped to
 * another group's mark, and the timeline was gone because somebody had put it away the day before).
 */
export type Kept = { get(key: string): string | null; set(key: string, value: string): void };

/** Somebody's own browser. (Private mode, storage that is blocked: nothing is kept, everything works all the same.) */
export const HIS: Kept = {
  get(key) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch {
      // not kept, still done
    }
  },
};

const SCREEN = "var.screen";

/** The court's touch screen during `game` ("" = none): what was kept with another one counts no more. */
export function keptWith(game: string): Kept {
  const read = (): Record<string, string> => {
    try {
      const all = JSON.parse(sessionStorage.getItem(SCREEN) ?? "null") as { game?: string; kept?: Record<string, string> } | null;
      return (all?.game === game && all.kept) || {};
    } catch {
      return {};
    }
  };
  return {
    get: (key) => read()[key] ?? null,
    set(key, value) {
      try {
        sessionStorage.setItem(SCREEN, JSON.stringify({ game, kept: { ...read(), [key]: value } }));
      } catch {
        // not kept, still done
      }
    },
  };
}

/** The game that is over and is watched again, from the page's address (the court website's links write it there). */
export function gameWatched(search: string): string | null {
  const game = new URLSearchParams(search).get("game") ?? "";
  return /^multi_\d{8}-\d{6}$/.test(game) ? game : null;
}

/** The game the page on `court`'s touch screen belongs to: the one that is watched again, else the one that is on there
 *  now, as the court computer says ("" = none, or nobody answers). */
export async function gameHere(court: string, search: string): Promise<string> {
  const again = gameWatched(search);
  if (again) return again;
  try {
    const r = await fetch("/court/api/score", { headers: courtHeaders(), cache: "no-store", credentials: "same-origin" });
    const d = (await r.json()) as { phase?: string; var_court?: string | null; id?: string | null };
    return d.phase === "recording" && d.var_court === court && d.id ? d.id : "";
  } catch {
    return "";
  }
}
