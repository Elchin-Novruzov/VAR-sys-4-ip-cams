import type { TFn } from "./i18n/translate";

/** The two teams' names as drawn (UX C007): a default stored by the court computer ("Team A" from its score, "Blue
 *  team" in the language START was pressed in) is written in the visitor's language; a name the players typed stays
 *  theirs. The same list as the court site's who.js. */
const DEFAULTS = {
  A: ["team a", "blue team", "синяя команда", "mavi komanda"],
  B: ["team b", "red team", "красная команда", "qırmızı komanda"],
};

/** `short`: "Blue" / "Red" for a narrow strip. */
export function teamName(name: string | null | undefined, team: "A" | "B", t: TFn, short = false): string {
  const n = (name ?? "").trim();
  if (n && !DEFAULTS[team].includes(n.toLowerCase())) return n;
  if (short) return t(team === "A" ? "team.blueShort" : "team.redShort");
  return t(team === "A" ? "team.blue" : "team.red");
}
