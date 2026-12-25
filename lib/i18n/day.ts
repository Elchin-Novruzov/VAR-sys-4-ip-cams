import type { Lang } from "./langs";

/** The months as they stand behind a number: "23 January", "23 января", "23 yanvar". Written out, because Node and the
 *  browsers do not agree about them (some have no Azerbaijani), and a clip's page is drawn by both. */
const MONTHS: Record<Lang, string> = {
  en: "January February March April May June July August September October November December",
  ru: "января февраля марта апреля мая июня июля августа сентября октября ноября декабря",
  az: "yanvar fevral mart aprel may iyun iyul avqust sentyabr oktyabr noyabr dekabr",
};
const HALF_A_YEAR_MS = 182 * 86_400_000;

/** A day as people say it, by the clock of whoever draws it; the year only when the day is far away. */
export function fmtDay(ms: number, lang: Lang, now = Date.now()): string {
  const d = new Date(ms);
  const year = Math.abs(ms - now) > HALF_A_YEAR_MS ? ` ${d.getFullYear()}` : "";
  return `${d.getDate()} ${MONTHS[lang].split(" ")[d.getMonth()]}${year}`;
}
