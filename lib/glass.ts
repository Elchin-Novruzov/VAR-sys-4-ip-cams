import type { CourtMarks } from "./types";

/**
 * WHAT PEOPLE CALL A LINE CAMERA: the glass it stands at. The court PC says it with the game's calls (lib/marks.ts):
 * which side each camera watches, and which side is at the left hand of whoever stands in front of the court's screen.
 * "Detector · cam1" is our name for it and says nothing to a player (the founder's test game, 31 December 2026).
 *
 * The names are in English like every camera's name in config/courts.json; lib/i18n/translate.ts camLabel says them in
 * the visitor's language. For the server and the browser: no Node.js here.
 */
export function glassNames(games: CourtMarks[]): Map<string, string> {
  const names = new Map<string, string>();
  // (oldest game first: where a camera stands now is what the newest one says)
  for (const g of games) {
    for (const side of [1, 2]) {
      const here = Object.keys(g.glass ?? {}).filter((path) => g.glass?.[path] === side).sort();
      here.forEach((path, i) => names.set(path, `${glassName(g, side)}${here.length > 1 ? ` ${i + 1}` : ""}`));
    }
  }
  return names;
}

/** One side's glass: "Left glass", "Right glass"; where nobody has said which is left, by the end's own name ("Glass · North end"). */
export function glassName(g: Pick<CourtMarks, "left" | "sides">, side: number): string {
  if (g.left) return side === g.left ? "Left glass" : "Right glass";
  const end = (g.sides[String(side)] ?? "").trim();
  if (/^n(orth)?$/i.test(end)) return "Glass · North end";
  if (/^s(outh)?$/i.test(end)) return "Glass · South end";
  return `Glass · ${end || side}`;
}
