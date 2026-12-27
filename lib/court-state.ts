/**
 * Free or taken, for a court on the courts page (2026-12-27, the UX round): the court computer's list of courts and its running game, put on this
 * site's courts. One computer plays ONE game at a time, so while Kort 2 plays the other courts of that computer are free and still cannot start.
 *
 * No imports: scripts/checks/easy-replay-check.ts and the client component load it.
 */

/** What the court website answers to /court/api/courts, as far as it is used here. */
export type PcSaid = {
  courts?: { slug: string; name: string; var_court?: string | null }[];
  status?: {
    phase?: string;
    now?: number;
    slug?: string | null;
    deadline?: number | null;
    var_url?: string | null;
  };
};

export type CourtNow =
  /** `start`: the court's page on the court website, "" = its list of courts (it has several we cannot tell apart). */
  | { kind: "free"; start: string }
  /** `until`: when the game's time is over (epoch s), null = not known, or over already. */
  | { kind: "plays"; page: string; until: number | null }
  /** Free, and its computer plays on another court. */
  | { kind: "waits"; until: number | null; game: string };

type Court = { slug: string; name: string };

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const pageOf = (slug: string) => `court/${encodeURIComponent(slug)}`;

/** null = the court computer does not serve this court. `fallback`: the court it serves when neither says so (COURT_PC_COURT). */
export function courtNow(said: PcSaid, court: Court, all: Court[], fallback: string): CourtNow | null {
  const theirs = said.courts ?? [];
  const st = said.status ?? {};
  const running = ["preparing", "starting", "recording", "stopping"].includes(st.phase ?? "");
  // while a game records to this site its address says which court it is (".../courts/court3/live")
  const played = running ? /\/courts\/([^/]+)\/live$/.exec(st.var_url ?? "")?.[1] : undefined;

  // theirs → ours: they say so, else the same name, else the running game's address; the rest is the fallback's
  const ours = new Map<string, string>();
  for (const c of theirs) {
    const to = c.var_court ?? all.find((x) => same(x.name, c.name))?.slug ?? (c.slug === st.slug ? played : undefined);
    if (to) ours.set(c.slug, to);
  }
  const of = (slug: string) => ours.get(slug) ?? fallback;
  const mine = theirs.filter((c) => of(c.slug) === court.slug);

  const until = st.deadline && st.deadline > (st.now ?? 0) ? st.deadline : null;
  if (running) {
    const at = played ?? (st.slug ? of(st.slug) : fallback);
    if (at === court.slug) return { kind: "plays", page: st.slug ? pageOf(st.slug) : "live", until };
    if (!mine.length) return null;
    return { kind: "waits", until, game: all.find((x) => x.slug === at)?.name ?? theirs.find((c) => c.slug === st.slug)?.name ?? "" };
  }
  if (!mine.length) return null;
  return { kind: "free", start: mine.length === 1 ? pageOf(mine[0].slug) : "" };
}

/** "17:53", the court's time. */
export const hhmm = (s: number) => new Date(s * 1000).toLocaleTimeString("en-GB", { timeZone: "Asia/Baku", hour: "2-digit", minute: "2-digit" });
