import { readFileSync, statSync } from "node:fs";
import { clubMode } from "./club-mode";

/**
 * Club mode: logins that are over before their time (2026-12-23). A ticket's session lasts 12 hours, and this site
 * asks nobody about it again. So an account the court website has deleted, or given a new password or another role,
 * and a tablet it has removed, would keep the replay for the rest of those hours. The court website writes them down
 * (padel_analytics inout/court_web/replay_ticket.py end()):
 *
 *   COURT_ENDED_FILE   { "<sub of the ticket>": <when, unix seconds>, ... }   written whole; lines older than 13 h go
 *
 * Every session of that sub whose ticket was written before that moment is signed out everywhere within seconds: the
 * pages and the APIs (auth.ts, the jwt callback), the video routes and the live view (lib/media-auth.ts), and a
 * ticket still on its way here (lib/ticket.ts). A login made afterwards is a good one. No file, or one that does not
 * say this: nobody is signed out by it.
 */
export function loginEnded(sub: string, iat: number): boolean {
  if (!clubMode()) return false;
  const at = over().get(sub);
  return at !== undefined && iat <= at && at < Date.now() / 1000 + AHEAD_S;
}

/** How often the file is looked at, at most (its time and size; it is read only when those changed). */
const LOOK_MS = 2000;
/** A line from a clock that was ahead ends nobody (the court website drops it too). */
const AHEAD_S = 10;
/** What Windows says while somebody puts a new file in its place: what was read last counts until the next look. */
const HELD = ["EPERM", "EACCES", "EBUSY"];

type Seen = { looked: number; mark: string; over: Map<string, number> };
// On globalThis: the dev server gives each route its own copy of this module.
const G = globalThis as unknown as { __padelEndedV1?: Seen };

function over(): Map<string, number> {
  const seen = (G.__padelEndedV1 ??= { looked: -Infinity, mark: "", over: new Map() });
  const file = process.env.COURT_ENDED_FILE;
  // (not Date.now(): the computer's clock may be put right at any moment)
  const now = performance.now();
  if (!file || now - seen.looked < LOOK_MS) return seen.over;
  seen.looked = now;
  try {
    const st = statSync(file);
    const mark = `${st.mtimeMs} ${st.size}`;
    if (mark === seen.mark) return seen.over;
    seen.over = read(readFileSync(file, "utf8"));
    seen.mark = mark;
  } catch (e) {
    if (HELD.includes((e as NodeJS.ErrnoException).code ?? "")) return seen.over;
    seen.over = new Map();
    seen.mark = "";
  }
  return seen.over;
}

function read(text: string): Map<string, number> {
  const d: unknown = JSON.parse(text);
  if (typeof d !== "object" || d === null || Array.isArray(d)) return new Map();
  return new Map(Object.entries(d).filter((e): e is [string, number] => typeof e[1] === "number"));
}
