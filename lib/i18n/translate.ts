import { DICT, type Key } from "./dictionary";
import type { Lang } from "./langs";

/** One text in the three languages: English is the source of truth (and the fallback), `ru` / `az` may be empty
 *  while a translation is missing. */
export type Entry = { en: string; ru: string; az: string };
/** `{name}` placeholders of a text and what fills them. */
export type Vars = Record<string, string | number>;
/** What a component calls: `t("login.title")`, `t("courts.camsStreaming", { k: 2, n: 4 })`. */
export type TFn = (key: Key, vars?: Vars) => string;

const ENTRIES = DICT as Record<string, Entry | undefined>;

/** The text of `key` in `lang`, `{name}` filled from `vars`. A missing translation falls back to English, a key
 *  that is not in the dictionary at all gives back the key itself (visible, never an exception). */
export function translate(lang: Lang, key: string, vars?: Vars): string {
  const entry = ENTRIES[key];
  let s = entry ? entry[lang] || entry.en : key;
  if (vars) s = s.replace(/\{(\w+)\}/g, (whole, name: string) => (name in vars ? String(vars[name]) : whole));
  return s;
}

export function makeT(lang: Lang): TFn {
  return (key, vars) => translate(lang, key, vars);
}

/** English text -> its entry, for the texts that come from outside (a server's error message, a clip's label that
 *  was one of the quick tags): only the keys under these prefixes are looked up this way. */
const REVERSE = new Map<string, Entry>();
let reverseBuilt = false;
const REVERSE_PREFIXES = ["err.", "tag.", "clip.default"];

/** The label a clip gets when nobody typed one, as it is STORED (lib/clips.ts); shown as `clip.default`. */
const STORED_DEFAULT_CLIP = "Saved moment";

/** `text` in `lang` when it is one of the known English texts of the `err.`, `tag.` groups or the default clip
 *  label, else `text` as it is. */
export function translateKnown(lang: Lang, text: string): string {
  if (text === STORED_DEFAULT_CLIP) return translate(lang, "clip.default");
  if (lang === "en") return text;
  if (!reverseBuilt) {
    reverseBuilt = true;
    for (const [key, entry] of Object.entries(ENTRIES)) {
      if (entry && REVERSE_PREFIXES.some((p) => key.startsWith(p)) && !REVERSE.has(entry.en)) REVERSE.set(entry.en, entry);
    }
  }
  const hit = REVERSE.get(text);
  if (hit) return hit[lang] || hit.en;
  // an offset message carries a number: "offset must be within ±30 s"
  const off = /^offset must be within ±([0-9.]+) s$/.exec(text);
  if (off) return translate(lang, "err.offset", { n: off[1] });
  return text;
}

/** The unit of seconds beside a number: "s", "с", "san". */
export function secUnit(lang: Lang): string {
  return translate(lang, "u.s");
}

/** The camera labels the club's config (`config/courts.json`) gives in English, in the visitor's language: the
 *  generic words only ("North end", "Court camera", "Pi 5 cam 1", the "Detector · " group word); a name the club
 *  chose for its own camera stays as written. */
const CAM_WORDS: Record<string, { ru: string; az: string }> = {
  "North end": { ru: "Северный торец", az: "Şimal ucu" },
  "South end": { ru: "Южный торец", az: "Cənub ucu" },
  "Court camera": { ru: "Камера корта", az: "Kort kamerası" },
  "PC camera": { ru: "ПК", az: "Kompüter" }, // short: "Detektor · Kompüter ka…" was cut on a phone
};
export function camLabel<T extends string | undefined>(lang: Lang, label: T): T {
  if (lang === "en" || !label) return label;
  const m = /^(Detector\s*·\s*)?(.*)$/.exec(label);
  if (!m) return label;
  const prefix = m[1] ? (lang === "ru" ? "Детектор · " : "Detektor · ") : "";
  const rest = m[2];
  const word = CAM_WORDS[rest];
  const pi = /^Pi (\d+) cam (\d+)$/.exec(rest);
  // "cam" short too: "Детектор · Pi 5 · камера 1" was cut on a phone's tile
  const out = word ? word[lang] : pi ? (lang === "ru" ? `Pi ${pi[1]} · кам. ${pi[2]}` : `Pi ${pi[1]} · kam. ${pi[2]}`) : rest;
  return (prefix + out) as T;
}
