import { opendir, readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { glassNames } from "./glass";
import { mediamtxStatus } from "./mediamtx";
import { recordingsDir } from "./recordings";
import type { CameraConfig, CourtConfig, CourtsFile } from "./types";

/** Every page and video request asks for the camera list (getCamera is the
 *  path check of every video route): what it reads is kept on globalThis --
 *  the dev server gives each route its own copy of this module -- so one
 *  look at the disk and one MediaMTX request serve all of them. The ages are
 *  by performance.now(): the computer's clock may be put right at any moment
 *  (lib/recordings.ts, lastRefresh). */
type CourtsState = {
  config?: { mtimeMs: number; checkedAt: number; courts: CourtConfig[] };
  /** `names`: what people call these cameras, where the court PC has said it (lib/glass.ts) */
  detectors: { paths: string[] | null; at: number; loading: Promise<string[]> | null; names?: Map<string, string> };
};
const G = globalThis as unknown as { __padelCourtsV1?: CourtsState };
const state = () => (G.__padelCourtsV1 ??= { detectors: { paths: null, at: 0, loading: null } });

function courtsPath() {
  const f = process.env.COURTS_FILE ?? "config/courts.json";
  // The ignore comment keeps Turbopack from tracing the whole project as a
  // dependency of this one runtime-resolved file.
  return path.isAbsolute(f) ? f : path.join(/* turbopackIgnore: true */ process.cwd(), f);
}

/** courts.json is looked at (a stat) at most this often, not on every request. */
const CONFIG_CHECK_MS = 1000;

/** Courts and cameras are deployment configuration, not user data, so they
 *  live in a checked-in JSON file rather than the database. The file is
 *  re-read when it changes, so an edit does not need a restart. */
async function configuredCourts(): Promise<CourtConfig[]> {
  const s = state();
  const now = performance.now();
  if (s.config && now - s.config.checkedAt < CONFIG_CHECK_MS) return s.config.courts;
  const p = courtsPath();
  const st = await stat(p);
  if (s.config && s.config.mtimeMs === st.mtimeMs) {
    s.config.checkedAt = now;
    return s.config.courts;
  }
  const parsed = JSON.parse(await readFile(p, "utf8")) as CourtsFile;
  s.config = { mtimeMs: st.mtimeMs, checkedAt: now, courts: parsed.courts };
  return parsed.courts;
}

/** The in/out system's high-speed cameras publish as `<court>-det-<camera
 *  name>`, named by the detector PC (padel_analytics: live_multi.py --var,
 *  the Court Control app). The kit goes to other courts with other cameras,
 *  so their names are not all in config/courts.json: any such camera that is
 *  publishing now, or has recordings in the buffer, is one of that court's
 *  cameras. The listed ones keep their labels. infra/mediamtx.yml accepts
 *  the same names (its `~^court[0-9]+-det-` path). */
export const DETECTOR_PATH_RE = /^(.+?)-det-([a-z0-9][a-z0-9_-]{0,23})$/;
/** The third to ninth security camera of a court (2026-12-23: a court has four to six, not only one behind each end):
 *  `<court>-cam3` ... `<court>-cam9`. The first two are `<court>-north` and `<court>-south`. They join by themselves
 *  like the detector cameras, but as the club's own (group "var"). */
export const EXTRA_CAMERA_RE = /^(.+)-cam([3-9])$/;
const joins = (p: string) => DETECTOR_PATH_RE.test(p) || EXTRA_CAMERA_RE.test(p);
/** The detector list is used as it is while younger than this... */
const DETECTORS_FRESH_MS = 2000;
/** ...and answered at once up to this age while one shared look refreshes it
 *  (past it, after a quiet spell, callers wait for the new list). A detector
 *  camera still joins or leaves within a few seconds of starting or stopping
 *  (the live page asks every 6 s, HANDOVER §4 "Several camera systems"). */
const DETECTORS_STALE_MS = 30_000;

/** Whether a camera folder holds a recording: stops at the first one (a full
 *  folder holds ~960 file names). */
async function hasRecording(dir: string): Promise<boolean> {
  try {
    for await (const e of await opendir(dir)) if (e.name.endsWith(".mp4")) return true; // leaving closes it
    return false;
  } catch {
    return false;
  }
}

async function scanDetectors(): Promise<string[]> {
  const [{ publishing }, folders] = await Promise.all([
    mediamtxStatus(),
    readdir(recordingsDir()).catch(() => [] as string[]),
  ]);
  // a folder counts only with a recording in it: MediaMTX leaves a camera's empty folder behind when its
  // last file is deleted, and a camera of a test court ("local1") stayed listed for days (2026-12-07)
  const recorded = await Promise.all(
    folders
      .filter(joins)
      .map(async (f) => ((await hasRecording(path.join(recordingsDir(), f))) ? f : null)),
  );
  const paths = [...new Set([...publishing, ...recorded.filter((f): f is string => f !== null)])].filter(joins).sort();
  state().detectors.names = await lineCameraNames(paths);
  return paths;
}

/** The glass each line camera stands at, from the calls the court PC sent (the newest game of a court says it). Read with the look at
 *  the folders, at most every DETECTORS_FRESH_MS, never for a single request. */
async function lineCameraNames(paths: string[]): Promise<Map<string, string>> {
  const slugs = new Set(paths.map((p) => DETECTOR_PATH_RE.exec(p)?.[1]).filter((s): s is string => !!s));
  if (!slugs.size) return new Map();
  // (asked for here, not at the top: lib/marks.ts comes back to this file through lib/clips.ts)
  const { readMarks } = await import("./marks");
  const games = await Promise.all([...slugs].map((s) => readMarks(s).catch(() => [])));
  return new Map(games.flatMap((g) => [...glassNames(g)]));
}

/** The detector cameras seen now (publishing, or with recordings). Answered
 *  from the last look and refreshed behind it: the request that found it
 *  expired used to make the look itself -- a MediaMTX call (2 s timeout) and
 *  a listing of every detector folder -- while every other request arriving
 *  meanwhile started its own. */
async function detectorPaths(): Promise<string[]> {
  const d = state().detectors;
  const age = performance.now() - d.at;
  if (d.paths && age < DETECTORS_FRESH_MS) return d.paths;
  const loading = (d.loading ??= scanDetectors()
    .then((paths) => {
      d.paths = paths;
      d.at = performance.now();
      return paths;
    })
    .catch(() => d.paths ?? [])
    .finally(() => {
      d.loading = null;
    }));
  if (d.paths && age < DETECTORS_STALE_MS) return d.paths;
  return loading;
}

function withDetectors(listedCourt: CourtConfig, paths: string[]): CourtConfig {
  const glass = state().detectors.names;
  // (a line camera that stands in config/courts.json has a name of its own there: the glass it stands at says more, and the replay page
  // calls it so everywhere)
  const court = { ...listedCourt, cameras: listedCourt.cameras.map((c) => (c.group === "detector" && glass?.has(c.path) ? { ...c, label: glass.get(c.path) as string } : c)) };
  const listed = new Set(court.cameras.map((c) => c.path));
  const extra: CameraConfig[] = [];
  const club: CameraConfig[] = [];
  for (const p of paths) {
    if (listed.has(p)) continue;
    const m = DETECTOR_PATH_RE.exec(p);
    const c = m ? null : EXTRA_CAMERA_RE.exec(p);
    if (m && m[1] === court.slug) extra.push({ path: p, label: glass?.get(p) ?? `Detector · ${m[2]}`, fps: 60, group: "detector" });
    if (c && c[1] === court.slug) club.push({ path: p, label: `Camera ${c[2]}`, fps: 25, group: "var" });
  }
  if (!club.length) return extra.length ? { ...court, cameras: [...court.cameras, ...extra] } : court;
  // the club's own cameras stay together, before the detector's
  const own = court.cameras.filter((c) => (c.group ?? "var") === "var");
  const rest = court.cameras.filter((c) => (c.group ?? "var") !== "var");
  return { ...court, cameras: [...own, ...club, ...rest, ...extra] };
}

/** Every court with its cameras: the listed ones plus the detector cameras
 *  (and further security cameras) seen in the last few seconds. */
export async function getCourts(): Promise<CourtConfig[]> {
  const [courts, detectors] = await Promise.all([configuredCourts(), detectorPaths()]);
  return detectors.length ? courts.map((c) => withDetectors(c, detectors)) : courts;
}

export async function getCourt(slug: string): Promise<CourtConfig | undefined> {
  return (await getCourts()).find((c) => c.slug === slug);
}

/** The live page's cameras: the club's always (a dead one says so on its
 *  tile), a detector camera only while the detector PC publishes it. */
export async function liveCameras(court: CourtConfig): Promise<CameraConfig[]> {
  const { publishing } = await mediamtxStatus();
  return court.cameras.filter((c) => (c.group ?? "var") === "var" || publishing.includes(c.path));
}

/** Every camera path the site is allowed to touch. Route handlers refuse
 *  anything else, so a crafted URL cannot reach an arbitrary MediaMTX path. */
export async function getCamera(
  cameraPath: string,
): Promise<{ court: CourtConfig; camera: CameraConfig } | undefined> {
  for (const court of await getCourts()) {
    const camera = court.cameras.find((c) => c.path === cameraPath);
    if (camera) return { court, camera };
  }
  return undefined;
}
