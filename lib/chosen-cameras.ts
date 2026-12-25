import type { CameraConfig } from "./types";

/**
 * Which of a court's cameras a visitor outside the club gets (lib/entrance.ts): at most two at a time. The server
 * decides it for the replay and the live page and hands them only these, so no script of theirs ever starts a third
 * player; the list of all of them comes beside, for the chooser (components/camera-choice.tsx).
 *
 * In this order: what the address asks for (`?cams=<path>,<path>`: the chooser writes it, and a link somebody sends
 * shows the same two), what this visitor chose last on this court (a cookie the chooser writes), else the court's two
 * ends, what there is of them. Names that are not this court's cameras are passed over, wherever they come from.
 */
export const MOST_OUTSIDE = 2;

/** The cookie that remembers the choice. (Not "padel_...": the front keeps those for the court website.) */
export const camsCookie = (court: string) => `var_cams_${court}`;

export function chosenCameras(
  cameras: CameraConfig[],
  asked: string | string[] | null | undefined,
  kept: string | null | undefined,
  /** `?camera=`: the one camera a link names (the live page's Replay out of a picture alone): it is one of the two. */
  one?: string | string[] | null,
): CameraConfig[] {
  const among = (names: string | string[] | null | undefined) =>
    [...new Set([names ?? []].flat().join(",").split(","))]
      .map((path) => cameras.find((c) => c.path === path))
      .filter((c): c is CameraConfig => !!c)
      .slice(0, MOST_OUTSIDE);
  const now = among(asked);
  if (now.length) return now;
  const before = among(kept);
  const two = before.length ? before : theEnds(cameras);
  const [named] = among(one);
  return !named || two.includes(named) ? two : [named, ...two].slice(0, MOST_OUTSIDE);
}

/** What a tap on a camera of the list makes of the ones shown: one of them goes (never the last one), another one comes
 *  -- in the place of the one chosen longest ago when there is no room (`recent`: the ones chosen here, the latest last),
 *  or in the place it was asked for (`instead`). */
export function afterTap(shown: string[], path: string, recent: string[], instead: string | null = null): string[] {
  if (shown.includes(path)) return shown.length === 1 || instead !== null ? shown : shown.filter((p) => p !== path);
  if (shown.length < MOST_OUTSIDE && instead === null) return [...shown, path];
  const age = (p: string) => recent.indexOf(p); // (-1: here since the page opened, so before all of these)
  const out = instead ?? shown.reduce((a, b) => (age(b) < age(a) ? b : a));
  return shown.map((p) => (p === out ? path : p));
}

/** The cameras behind the two ends of a court; without them its first security cameras, else its first ones. */
export function theEnds<C extends { path: string; group?: string }>(cameras: C[]): C[] {
  const club = cameras.filter((c) => (c.group ?? "var") === "var");
  const ends = club.filter((c) => /-(?:north|south)$/.test(c.path));
  return [ends, club, cameras].find((l) => l.length)?.slice(0, MOST_OUTSIDE) ?? [];
}
