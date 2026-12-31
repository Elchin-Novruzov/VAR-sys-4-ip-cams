import type { CameraConfig, CourtMarks } from "./types";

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

/** Where a picture lies over the players' keys (components/easy-deck.css, [data-inset]): in the first or the second half (one above the other, on a wide
 *  screen beside each other); a line camera small in a corner of it. `two`: two line cameras lie on this half: smaller, and the name of the picture beside them. */
export type Spot = { half: 1 | 2; small?: "left" | "right"; two?: boolean };

/**
 * TWO SECURITY CAMERAS AND LINE CAMERAS (31 December 2026, the founder at the court's screen: "the replay videos are kinda small"): the two that show the
 * court are as large as on a court without line cameras, and each line camera lies small in the upper corner of the one at its own end. Null: any other
 * number of cameras, or three of them at one glass; the pictures then share the room evenly, as they always did.
 */
export function spotsOf(shown: CameraConfig[], games: CourtMarks[]): Map<string, Spot> | null {
  const court = shown.filter((c) => c.group !== "detector");
  const lines = shown.filter((c) => c.group === "detector").map((c) => c.path).sort();
  if (court.length !== 2 || !lines.length) return null;
  const ends = court.map((c) => endOf(c.label));
  // which half each line camera belongs to: its side's end, by name; where the names say nothing, side 1 is the first (the newest game is right, as above)
  const at = new Map<string, number>();
  for (const g of games) {
    const [one, two] = [1, 2].map((side) => (ends[0] === ends[1] ? -1 : ends.indexOf(endOf(g.sides[String(side)] ?? ""))));
    const first = one >= 0 ? one : two >= 0 ? 1 - two : 0;
    for (const [path, side] of Object.entries(g.glass ?? {})) at.set(path, side === 1 ? first : 1 - first);
  }
  const halves: string[][] = [[], []];
  for (const path of lines) if (at.has(path)) halves[at.get(path)!].push(path);
  // (the calls say it some seconds after the camera begins: until then the emptier half)
  for (const path of lines) if (!at.has(path)) halves[halves[0].length <= halves[1].length ? 0 : 1].push(path);
  if (halves.some((h) => h.length > 2)) return null;
  const spots = new Map<string, Spot>();
  halves.forEach((h, i) => {
    const here: Spot = { half: i === 0 ? 1 : 2, two: h.length > 1 };
    spots.set(court[i].path, here);
    // (one: the corner opposite to the name of the picture it lies on; two: in the order of their numbers)
    h.forEach((path, n) => spots.set(path, { ...here, small: here.two && n === 0 ? "left" : "right" }));
  });
  return spots;
}

/** Has this camera no picture of the moment, and none for a minute around it (`ranges`: what it recorded), or can this browser not show it? A short hole is no
 *  reason to arrange everything anew, and while a camera is only being connected again its last picture stands. */
export function showsNothing(tile: { kind: string; msg?: string } | undefined, ranges: [number, number][] | undefined, wall: number | null): boolean {
  if (tile?.kind === "gap") return wall !== null && !(ranges ?? []).some(([from, to]) => wall >= from - 60_000 && wall <= to + 60_000);
  return tile?.kind === "error" && tile.msg !== "rc.tile.reconnect";
}

/** The name on a small one: the picture it lies on says which end it is, so "Glass · North end" is "Glass" there, and of two at one end they are "Glass 1" and
 *  "Glass 2" ("Левое стекло 2" has no room on a phone). Before its game has said which glass it stands at: "Glass" too. */
export function smallName(label: string, spot: Spot): string {
  if (spot.two) return `Glass ${spot.small === "left" ? 1 : 2}`;
  return /^Detector\b/.test(label) ? "Glass" : label.split(" · ")[0];
}

/** "North end", "north", "N": the same end. */
function endOf(name: string): string {
  const end = name.trim().toLowerCase().replace(/\s+end$/, "");
  return /^n(orth)?$/.test(end) ? "north" : /^s(outh)?$/.test(end) ? "south" : end;
}
