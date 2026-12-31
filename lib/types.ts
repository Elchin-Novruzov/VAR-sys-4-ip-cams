import type { ObjectId } from "mongodb";
import type { ClipMissing, Stretches } from "./clip-clock";

export type UserRole = "admin" | "staff" | "player";

/** An account's role: a person's, or "court" (2026-12-28): the account of one court, for the screen that stands at it. */
export type AccountRole = UserRole | "court";

/** A signed-in visitor's role: a person's, or "screen", the court's own touch screen (lib/screen-rules.ts): signed in with
 *  its court's account on our server, with a ticket on a court's own computer (lib/ticket.ts). It always has its court. */
export type SessionRole = UserRole | "screen";

export type UserDoc = {
  _id?: ObjectId;
  /** optional since 2026-12-09 (a player's account may have only a name; lib/accounts.ts) */
  email?: string;
  name: string;
  passwordHash: string;
  role: AccountRole;
  /** role "court": which one ("court3", config/courts.json) */
  court?: string;
  createdAt: Date;
};

/** One camera as MediaMTX knows it: `path` is the stream name the camera publishes to. */
export type CameraConfig = {
  path: string;
  label: string;
  /** Frame rate the camera is set to. Drives the frame-step size in the player. */
  fps: number;
  /** "var": the club's security cameras through the NVR relay (always on).
   *  "detector": the in/out system's high-speed cameras, published by the
   *  detector PC while it runs (padel_analytics live_multi.py --var).
   *  Drives the focus buttons; absent = "var". */
  group?: "var" | "detector";
};

export type CourtConfig = {
  slug: string;
  name: string;
  club: string;
  /** How far back replay is available; must match recordDeleteAfter in infra/mediamtx.yml. */
  retentionHours: number;
  /** false: the court has no line cameras, so there are no calls, no drawings, no statistics and no 3D of its games
   *  (the court website writes it on a court's own computer); absent = it has. */
  calls?: boolean;
  cameras: CameraConfig[];
};

export type CourtsFile = { courts: CourtConfig[] };

/** A saved moment: one MP4 file per camera, cut from the rolling buffer. */
export type ClipDoc = {
  _id?: ObjectId;
  courtSlug: string;
  label: string;
  /** Wall-clock start of the clip. */
  start: Date;
  /** How long it plays: a hole in the recording is not in it. */
  durationSec: number;
  /** `has`: from which second of the clip to which this film has pictures, when that is not all of it. */
  cameras: { path: string; label: string; file: string; bytes: number; has?: Stretches }[];
  createdBy: string;
  createdAt: Date;
  /** Unguessable token for the public share page. */
  shareToken: string;
  /** What of the time asked for is not in it; absent when (nearly) all of it is. */
  missing?: ClipMissing;
  /** Saved from the court's own touch screen (club mode): it has a limit an hour. */
  screen?: boolean;
};

/** ClipDoc as sent to the browser. */
export type SerializedClip = {
  id: string;
  courtSlug: string;
  /** The court's name; its short one when there is no such court any more. */
  court?: string;
  label: string;
  start: string;
  durationSec: number;
  cameras: { path: string; label: string; bytes: number; has?: Stretches }[];
  missing?: ClipMissing;
  createdBy: string;
  createdAt: string;
  shareToken: string;
  /** The share link works until then (lib/clips.ts SHARE_DAYS). */
  shareUntil: string;
  /** When the clip goes by itself (club mode with CLIP_KEEP_DAYS); absent = it stays. */
  goesAt?: string;
};


// ---- drawings and analytics over the video (lib/overlay.ts) ----
// Uploaded by the court PC per camera; times are epoch ms on that camera's
// OWN recording clock (before its Align offset); coordinates are pixels in
// the camera's native picture (`size`).

export type OverlayPoint = [number, number];

/** A camera's fixed drawing: court lines, the wall, the box. Replaced on each upload. */
export type OverlayStatic = {
  camera: string;
  kind: "cctv" | "detector";
  size: [number, number];
  farEnd?: "top" | "bottom" | "left" | "right";
  /** The analytics mini-map, drawn as seen from this camera's end: true = y 20 m at the top (the camera
   *  at the y 0 end), false = y 0 at the top. Turned round, not mirrored: x 0 is on the left only when
   *  y 20 is at the top (court metres right-handed, x growing to the right looking from y 0 to y 20). */
  mapFlip: boolean;
  /** Open polylines (court lines). */
  lines: OverlayPoint[][];
  /** Closed shapes. */
  polygons: { role: "wall" | "box" | "court"; label: string; points: OverlayPoint[] }[];
};

/** One person: [x0, y0, x1, y1, label, team]. */
export type OverlayPerson = [number, number, number, number, string, "N" | "S" | ""];

export type OverlayEvent = {
  t: number;
  type: "bounce" | "shot" | "call";
  x: number | null;
  y: number | null;
  label: string;
  detail: string;
  color: "in" | "out" | "info";
};

export type OverlayPanel = {
  rally_s: number | null;
  shots: number | null;
  /** Court metres: x 0..10 across, y 0..20 along, the net at y = 10. */
  players: { label: string; team: "N" | "S" | ""; x: number; y: number; dist_m: number | null; kmh: number | null }[];
  ball: { x: number; y: number; z: number | null } | null;
  last_shot: { kmh: number | null; by: string; type: string; t: number | null } | null;
  score: string | null;
};

/** One minute of a camera's moving drawings, [start, start + 60 s). */
export type OverlayChunk = {
  camera: string;
  start: number;
  end: number;
  size: [number, number] | null;
  /** People, ~12.5 samples a second: [t, people]. */
  boxes: [number, OverlayPerson[]][];
  /** The ball in this picture: [t, x, y]. */
  ball: [number, number, number][];
  events: OverlayEvent[];
  /** The analytics card, ~2 a second: [t, panel]. */
  panel: [number, OverlayPanel][];
};

/** GET /api/overlay/available: per camera, on that camera's own clock. `kind` is the fixed drawing's
 *  (null: none); `spans` are the stretches with something moving drawn (the ball, people, calls, the
 *  card; joined when under 90 s apart), so the page can say where they are and jump there. */
export type OverlayAvailability = {
  static: boolean;
  first: number | null;
  last: number | null;
  kind?: OverlayStatic["kind"] | null;
  spans?: [number, number][];
};

/** The game's line calls and points on the replay bar (lib/marks.ts), as the court PC sends them. Times are
 *  epoch ms on the recording clock of the camera named in `cam` (before its Align offset). */
export type MarkCall = {
  type: "call";
  t: number;
  cam: string;
  key: string;
  side: number | null;
  call: "IN" | "OUT";
  /** in: a floor bounce; wall: the glass first; double: two bounces */
  kind: "in" | "wall" | "double";
  /** how the two cameras of the side decided it */
  how: "agree" | "disagree" | "single";
  /** the camera that decided it (a detector camera path) */
  by: string | null;
  corrected: boolean;
};
export type MarkPoint = {
  type: "point";
  t: number;
  cam: string;
  n: number;
  team: "A" | "B";
  team_name: string;
  why: "out" | "double bounce" | "tap";
  kind: "wall" | "double" | null;
  side: number | null;
  /** the call that decided it (a tapped point: its last call), or null */
  key: string | null;
  /** the score after it, the winner's part in brackets: "30-[40]", "GAME 0-[1]" */
  score: string;
  ended: "game" | "set" | "match" | null;
};
export type Mark = MarkCall | MarkPoint;
/** GET /api/overlay/marks?court=: each game (run) the court PC sent, with its side names, the side at the left hand of whoever
 *  stands in front of the court's screen, and the side each line camera watches (lib/glass.ts; an older court PC says neither). */
export type CourtMarks = {
  run: string;
  start?: { t: number; cam: string };
  sides: Record<string, string>;
  left?: 1 | 2;
  glass?: Record<string, 1 | 2>;
  marks: Mark[];
};
