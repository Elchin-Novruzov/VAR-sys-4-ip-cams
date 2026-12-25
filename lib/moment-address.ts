/**
 * The replay page's address with the moment on screen in it, so that a reload, signing in again and the way back from
 * another page come to the same picture (lib/replay-opening.ts reads it when the page opens). Without it a judge who
 * stood on a ball two minutes ago was at the newest moment again after a reload.
 *
 * `moment`: the court clock (ms) and whether the picture stands still there; null while the page is live, where nothing
 * is worth keeping. How the page was opened (`ago`, `back`: so long before the time it was opened) does not count any
 * more then; both words stay, empty, because the way back to the live page hangs on them. `to`, the end of the rally
 * that began at the old `at`, goes with it. Everything else in the address stays as it is.
 */
export function momentAddress(search: string, moment: { at: number; paused: boolean } | null): string {
  const q = new URLSearchParams(search);
  const at = moment && String(Math.ceil(moment.at));      // (a picture can begin between two milliseconds: rounded down it was the one before)
  if (q.get("at") !== at) q.delete("to");
  q.delete("at");
  q.delete("paused");
  for (const k of ["ago", "back"]) if (q.has(k)) q.set(k, "");
  if (at) q.set("at", at);
  if (moment?.paused) q.set("paused", "1");
  const s = q.toString();
  return s && `?${s}`;
}
