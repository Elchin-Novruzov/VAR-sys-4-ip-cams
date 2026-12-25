/** Wall-clock helpers for the player. Everything is shown in the viewer's
 *  local time; the recorder stores UTC and the API speaks ISO 8601. */

export function fmtClock(ms: number): string {
  return new Date(ms).toLocaleTimeString([], { hour12: false });
}

export function fmtDateTime(ms: number): string {
  // Hand-rolled, not toLocaleString: Node and the browser resolve the default
  // locale differently, and a clip page renders this on both sides.
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

/** The same moment as the club's clock has it, for `fmtDateTime` and `fmtDay`. On a court's own computer (`club`) that is
 *  the clock there. Our own server's is UTC, and a page keeps what the server drew: a clip of 22:45 was said to be of
 *  18:45. (Baku is four hours ahead of UTC all year.) */
export function byClubClock(ms: number, club: boolean): number {
  return club ? ms : ms + (240 + new Date(ms).getTimezoneOffset()) * 60_000;
}

export function fmtDuration(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, "0")}`;
}

/** `kb` / `mb`: the unit words of the visitor's language (lib/i18n `u.kb`, `u.mb`); English by default. */
export function fmtBytes(n: number, units: { kb: string; mb: string } = { kb: "KB", mb: "MB" }): string {
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} ${units.kb}`;
  return `${(n / (1024 * 1024)).toFixed(1)} ${units.mb}`;
}
