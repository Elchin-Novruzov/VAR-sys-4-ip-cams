import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

/**
 * The club whose computer this site runs on (2026-12-23): its name and its logo.
 *
 * Our own server shows the first club's courts and has none of these settings: every page there is what it always was.
 * On a court's own computer in another club the court website beside this one says who the club is (padel_analytics
 * inout/court_web/club.py, handed over by replay_config.site_env):
 *   CLUB_NAME    its name. Not set = the first club, and the other two are not looked at.
 *   CLUB_LOGO    its logo, a PNG for a dark page, at most 640 x 146 (the size of the first club's logo)
 *   CLUB_BADGE   a small square picture of it: a phone's header, the browser's tab, the home screen
 *
 * They are read once: the court website starts this site again after the name or the logo changed. For the server only;
 * the few pieces that the browser draws get theirs from components/club-look.tsx, so the first club's name is in no
 * file that another club's visitor downloads.
 */
export type Picture = { src: string; width: number; height: number };
export type OwnClub = { name: string; first: boolean; logo: Picture | null; badge: Picture | null };

const FIRST: OwnClub = {
  name: "Padel Center Baku",
  first: true,
  logo: { src: "/brand/logo-light.png", width: 640, height: 146 },
  badge: null,
};

type Files = Map<string, Buffer<ArrayBuffer>>;
let read: { club: OwnClub; files: Files } | null = null;

/** A PNG from the disk under an address of its own content: a new logo is a new address, so a browser may keep it. */
function picture(kind: string, file: string | undefined, files: Files): Picture | null {
  if (!file) return null;
  try {
    const data = readFileSync(/* turbopackIgnore: true */ file);
    // eight bytes that every PNG begins with, then its first block: the width and the height
    if (data.length < 33 || data.toString("latin1", 0, 8) !== "\x89PNG\r\n\x1a\n") throw new Error("not a PNG");
    const [width, height] = [data.readUInt32BE(16), data.readUInt32BE(20)];
    if (!width || !height) throw new Error("no size");
    const name = `${kind}-${createHash("sha256").update(data).digest("hex").slice(0, 12)}.png`;
    files.set(name, data);
    return { src: `/club/${name}`, width, height };
  } catch (e) {
    console.error(`club: ${kind} not read`, (e as Error).message);
    return null;
  }
}

function load() {
  if (read) return read;
  const files: Files = new Map();
  const name = (process.env.CLUB_NAME ?? "").trim();
  const club = name
    ? { name, first: false, logo: picture("logo", process.env.CLUB_LOGO, files), badge: picture("badge", process.env.CLUB_BADGE, files) }
    : FIRST;
  return (read = { club, files });
}

export const ownClub = (): OwnClub => load().club;

/** One of the two pictures by the name in its address, for app/club/[file]. */
export const clubFile = (name: string) => load().files.get(name) ?? null;
