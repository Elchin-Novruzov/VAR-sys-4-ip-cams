import { EASY } from "./dict/easy";
import { GAME } from "./dict/game";
import { LIVE } from "./dict/live";
import { OUTSIDE } from "./dict/outside";
import { PLAYERS } from "./dict/players";
import { REPLAY } from "./dict/replay";
import { SHELL } from "./dict/shell";

/** Every text of the site in English, Russian and Azerbaijani, one entry per text: `{ en, ru, az }`.
 *  Keys are short and grouped by page (`login.title`, `rc.stats`, `lg.paused`); `{name}` marks a placeholder
 *  that `translate(lang, key, { name })` fills. English is the source of truth and the fallback of an empty
 *  `ru` / `az`. The groups live in dict/*.ts so that no file grows past what a person can review in one go. */
export const DICT = { ...SHELL, ...PLAYERS, ...REPLAY, ...LIVE, ...OUTSIDE, ...GAME, ...EASY };
/** A key of the dictionary: `t("login.title")` is checked by the compiler. */
export type Key = keyof typeof DICT;
