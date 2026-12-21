import { cookies, headers } from "next/headers";
import { LANG_COOKIE, isLang, langFromAcceptLanguage, type Lang } from "./langs";
import { makeT, type TFn } from "./translate";

/** The visitor's language on the server: the `padel_lang` cookie, else the first of en / ru / az in the
 *  Accept-Language header, else English. Reading the request makes the page dynamic (all of this site's pages are,
 *  they check the session). */
export async function getLang(): Promise<Lang> {
  const saved = (await cookies()).get(LANG_COOKIE)?.value;
  if (isLang(saved)) return saved;
  return langFromAcceptLanguage((await headers()).get("accept-language"));
}

export type ServerT = TFn & { lang: Lang };

/** `const t = await getT()` in a server component or a route handler: `t("key", vars)` and `t.lang`. */
export async function getT(): Promise<ServerT> {
  const lang = await getLang();
  return Object.assign(makeT(lang), { lang });
}
