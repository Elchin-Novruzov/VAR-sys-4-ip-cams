/** The pieces of video a person is likely to jump to next (the last rally again, a point on the list, ten seconds back) are fetched while nothing
 *  else is being loaded, so the jump finds them in the browser's memory (2026-12-29: 0.35-0.75 s from the tap, half of it one trip to the
 *  server). One piece at a time, at the lowest priority, never on a line that has no room for it. Browser only. */

/** A piece of two seconds that takes longer than this to arrive: the line is needed for what is on the screen. */
const ROOM_SEC = 0.7;
/** So many pieces are remembered as fetched; the browser throws old ones away by itself. */
const KNOWN = 120;

type Line = { saveData?: boolean; effectiveType?: string; type?: string };

export class ReadAhead {
  private had = new Set<string>();
  private now: AbortController | null = null;
  private url = "";

  /** Fetches the first of `urls` that is not here yet. `loadSec`: how long the pieces on the screen took to arrive lately. */
  next(urls: string[], loadSec: number | null) {
    if (this.now || loadSec === null || loadSec > ROOM_SEC) return;
    const line = (navigator as Navigator & { connection?: Line }).connection;
    if (line?.saveData || line?.type === "cellular" || /^(slow-)?[23]g$/.test(line?.effectiveType ?? "")) return;
    const url = urls.find((u) => !this.had.has(u));
    if (!url) return;
    const stop = (this.now = new AbortController());
    this.url = url;
    this.had.add(url);
    if (this.had.size > KNOWN) this.had.delete(this.had.values().next().value!);
    fetch(url, { credentials: "same-origin", signal: stop.signal, priority: "low" } as RequestInit)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .catch(() => { if (stop.signal.aborted) this.had.delete(url); })
      .finally(() => { if (this.now === stop) this.now = null; });
  }

  /** Somebody has jumped: the line is theirs. A piece on its way that the jump itself needs (`wanted`) goes on: the browser gives it to both. */
  stop(wanted: (string | null | undefined)[] = []) {
    if (this.now && wanted.includes(this.url)) return;
    this.now?.abort();
    this.now = null;
  }
}
