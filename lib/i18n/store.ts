import { LANG_COOKIE, LANG_MAX_AGE, LANG_STORAGE, isLang, type Lang } from "./langs";

/** Remember the visitor's choice in the browser: the cookie (the server reads it, and so does the court website
 *  under /court) and `localStorage.padel_lang` (the court website reads that first). Browser only. */
export function rememberLang(lang: Lang): void {
  try {
    document.cookie = `${LANG_COOKIE}=${lang}; path=/; max-age=${LANG_MAX_AGE}; SameSite=Lax`;
  } catch {
    // cookies refused: the language still follows Accept-Language
  }
  try {
    localStorage.setItem(LANG_STORAGE, lang);
  } catch {
    // a private window
  }
}

/** The language the court website left in this browser's storage before it also wrote the cookie, else null. */
export function storedLang(): Lang | null {
  try {
    const v = localStorage.getItem(LANG_STORAGE);
    return isLang(v) ? v : null;
  } catch {
    return null;
  }
}

/** Whether the language cookie is set. */
export function hasLangCookie(): boolean {
  return document.cookie.split(";").some((c) => c.trim().startsWith(`${LANG_COOKIE}=`));
}
