/** The three languages of the site and how the visitor's one is found.
 *
 *  The choice lives in a cookie named `padel_lang` (`en`, `ru` or `az`; path /, one year, SameSite=Lax). The court
 *  website under /court (padel_analytics inout/court_web, static/i18n.js `setLang`) writes the very same cookie and
 *  `localStorage.padel_lang`, so one choice applies to both parts of the one website. With no cookie the first of
 *  the three found in the browser's Accept-Language header decides, else English. Plain module: server and client
 *  both import it. */

export const LANGS = ["en", "ru", "az"] as const;
export type Lang = (typeof LANGS)[number];

export const DEFAULT_LANG: Lang = "en";
export const LANG_COOKIE = "padel_lang";
export const LANG_STORAGE = "padel_lang";
/** One year, in seconds (the court website writes the same). */
export const LANG_MAX_AGE = 31_536_000;

/** The buttons' words: what each language calls itself, never translated. */
export const LANG_NAMES: Record<Lang, { short: string; name: string }> = {
  en: { short: "EN", name: "English" },
  ru: { short: "RU", name: "Русский" },
  az: { short: "AZ", name: "Azərbaycanca" },
};

export function isLang(v: unknown): v is Lang {
  return typeof v === "string" && (LANGS as readonly string[]).includes(v);
}

/** The first of en / ru / az in an Accept-Language header (`ru-RU,ru;q=0.9,en;q=0.8`), best weight first, a tag
 *  with q=0 left out; `en` when none of the three is in it. */
export function langFromAcceptLanguage(header: string | null | undefined): Lang {
  if (!header) return DEFAULT_LANG;
  const found: { lang: Lang; q: number; at: number }[] = [];
  header.split(",").forEach((part, at) => {
    const [tag, ...params] = part.trim().split(";");
    const primary = tag.trim().toLowerCase().split("-")[0];
    if (!isLang(primary)) return;
    let q = 1;
    for (const p of params) {
      const m = /^\s*q\s*=\s*([0-9.]+)\s*$/i.exec(p);
      if (m) q = Number(m[1]);
    }
    if (Number.isFinite(q) && q > 0) found.push({ lang: primary, q, at });
  });
  found.sort((a, b) => b.q - a.q || a.at - b.at);
  return found[0]?.lang ?? DEFAULT_LANG;
}
