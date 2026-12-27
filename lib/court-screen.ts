/**
 * A court's own screen on OUR server (2026-12-26, the UX round: the menu and "Sign out" stood in the players' hands there). It is signed in with a
 * player's account, so its role says nothing; the court website, at this same address, keeps in the browser which court it stands at
 * (padel_analytics court_web static/app.js `kiosk()`). This site keeps the same word as a cookie, so the first HTML has the right bar already.
 *
 * It decides what is DRAWN, and which clips are listed; whoever writes the cookie by hand sees less, never more.
 * (A court with a computer of its own has the role "screen" instead: lib/screen-rules.ts.)
 *
 * No imports: the checks and the client components load it.
 */
export const SCREEN_KEY = "padel_kiosk"; // the court website's, localStorage: its own name of the court ("kort-2")
export const SCREEN_COOKIE = "padel_court_screen";

/** The court website's name of a court, or null (server.py SLUG_RE). */
export function screenSlug(v: string | null | undefined): string | null {
  return v && /^[a-z0-9][a-z0-9_-]{0,59}$/.test(v) ? v : null;
}

/** Runs before anything is painted (app/layout.tsx). Where the browser says something else than the cookie, the cookie is written and the page
 *  asked for once more; once only, and only when the cookie was really taken. */
export const SCREEN_SCRIPT = `(function(){try{var k=localStorage.getItem("${SCREEN_KEY}")||"",c=function(){var m=document.cookie.match(/(?:^|; )${SCREEN_COOKIE}=([^;]*)/);return m?m[1]:""};if(!/^[a-z0-9][a-z0-9_-]{0,59}$/.test(k))k="";if(k===c())return;document.cookie="${SCREEN_COOKIE}="+k+"; path=/; max-age="+(k?31536000:0)+"; SameSite=Lax";if(c()===k&&/^\\/(courts|clips|replay|cameras)(\\/|$)/.test(location.pathname)){document.documentElement.style.visibility="hidden";location.reload()}}catch(e){}})()`;

/** The court this screen stands at, for the court website: it takes another court's screen for a visitor (server.py `may_play`). */
export function courtScreen(): string | null {
  try {
    return screenSlug(localStorage.getItem(SCREEN_KEY));
  } catch {
    return null;
  }
}

/** What every question to the court website brings with it. */
export function courtHeaders(): Record<string, string> {
  const at = courtScreen();
  return { "X-Padel": "1", ...(at ? { "X-Court-Screen": at } : null) };
}

/** The same for its live feed, which cannot send headers. */
export function courtFeed(url: string): string {
  const at = courtScreen();
  return at ? `${url}${url.includes("?") ? "&" : "?"}screen=${encodeURIComponent(at)}` : url;
}
