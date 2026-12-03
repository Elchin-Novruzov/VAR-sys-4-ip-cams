/**
 * Synthetic drawings and analytics for the replay page's Drawings /
 * Analytics buttons (lib/overlay.ts), uploaded the way the court PC does it:
 * a static layer per camera, then one chunk per minute, re-sending the
 * growing minute. For trying the overlays on a local stack (`pnpm mediamtx`
 * with a scratch config, `pnpm sim`, `pnpm dev`, see scripts/checks/README.md).
 *
 *   pnpm overlay-demo                 # the last 10 minutes, once
 *   WATCH=1 pnpm overlay-demo         # then the current minute every 3 s
 *
 * Environment (pnpm loads .env.local):
 *   BASE       the site (default http://localhost:3000)
 *   CAMERAS    comma-separated paths (default court1-north,court1-south); a
 *              `-det-` path gets a detector camera's drawing (wall, box, calls)
 *   MINUTES    how far back (default 10)
 *   WATCH=1    keep sending the current minute every 3 s (a growing minute)
 *   GZIP=0     send plain JSON (default gzip, like the PC)
 *   DRAWN_AGENT_TOKEN or PUBLISH_PASS   the agent token (the site's own)
 *
 * The pictures are made up -- a court in perspective, four players moving
 * about, a ball going back and forth -- but every value is a function of the
 * time, so a minute sent twice is the same minute, and a frame shows the
 * drawing of its own moment: frame-step the replay and the ball moves on
 * one sample per frame.
 */
import { gzipSync } from "node:zlib";

const BASE = (process.env.BASE ?? "http://localhost:3000").replace(/\/$/, "");
const CAMERAS = (process.env.CAMERAS ?? "court1-north,court1-south").split(",").map((s) => s.trim()).filter(Boolean);
const MINUTES = Math.max(1, Math.min(60, Number(process.env.MINUTES ?? 10)));
const WATCH = process.env.WATCH === "1";
const GZIP = process.env.GZIP !== "0";
const TOKEN = process.env.DRAWN_AGENT_TOKEN || process.env.PUBLISH_PASS || "";
const MINUTE = 60_000;

type Pt = [number, number];

// ------------------------------------------------------------- the game

/** A small deterministic random number in [0, 1) for an integer seed. */
function rnd(seed: number) {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

const RALLY_MS = 24_000;
const BREAK_MS = 6_000;
const HIT_MS = 1_500;
const PLAYERS = [
  { label: "NL", team: "N" as const, home: [2.6, 16.5] as Pt },
  { label: "NR", team: "N" as const, home: [7.4, 16.5] as Pt },
  { label: "SL", team: "S" as const, home: [2.6, 3.5] as Pt },
  { label: "SR", team: "S" as const, home: [7.4, 3.5] as Pt },
];

/** A player's spot on the court (metres: x across 0..10, y along 0..20). */
function playerAt(i: number, t: number): Pt {
  const p = PLAYERS[i];
  const s = t / 1000;
  return [
    Math.min(9.6, Math.max(0.4, p.home[0] + 1.6 * Math.sin(s * 0.9 + i * 1.7) + 0.5 * Math.sin(s * 2.3 + i))),
    Math.min(19.6, Math.max(0.4, p.home[1] + 1.4 * Math.sin(s * 0.6 + i * 2.1))),
  ];
}

function speedAt(i: number, t: number) {
  const a = playerAt(i, t - 250);
  const b = playerAt(i, t + 250);
  return Math.hypot(b[0] - a[0], b[1] - a[1]) * 2 * 3.6; // km/h
}

/** Metres run since the start of the hour (made up: a steady pace per player). */
function distanceAt(i: number, t: number) {
  const h0 = Math.floor(t / 3600_000) * 3600_000;
  return ((t - h0) / 1000) * (1.05 + 0.12 * i);
}

type Rally = { n: number; start: number; end: number };
function rallyOf(t: number): Rally {
  const n = Math.floor(t / (RALLY_MS + BREAK_MS));
  const start = n * (RALLY_MS + BREAK_MS);
  return { n, start, end: start + RALLY_MS };
}

/** Hit k of a rally: who hits (alternating teams), where the ball lands. */
function hit(r: Rally, k: number) {
  const t = r.start + k * HIT_MS;
  const from = k % 2 === 0 ? (rnd(r.n * 31 + k) < 0.5 ? 0 : 1) : rnd(r.n * 31 + k) < 0.5 ? 2 : 3;
  const to = k % 2 === 0 ? (rnd(r.n * 37 + k) < 0.5 ? 2 : 3) : rnd(r.n * 37 + k) < 0.5 ? 0 : 1;
  const kmh = Math.round(35 + rnd(r.n * 41 + k) * 60);
  const type = ["drive", "volley", "bandeja", "lob", "smash"][Math.floor(rnd(r.n * 43 + k) * 5)];
  return { t, from, to, kmh, type };
}

/** The ball in court metres (x, y, height z), or null between rallies. */
function ballAt(t: number): [number, number, number] | null {
  const r = rallyOf(t);
  if (t >= r.end) return null;
  const k = Math.floor((t - r.start) / HIT_MS);
  const h = hit(r, k);
  const a = playerAt(h.from, h.t);
  const b = playerAt(h.to, h.t + HIT_MS);
  const u = (t - h.t) / HIT_MS;
  const bounceU = 0.72;
  const bx = a[0] + (b[0] - a[0]) * bounceU;
  const by = a[1] + (b[1] - a[1]) * bounceU;
  let x: number, y: number, z: number;
  if (u < bounceU) {
    const v = u / bounceU;
    x = a[0] + (bx - a[0]) * v;
    y = a[1] + (by - a[1]) * v;
    z = 1.0 * (1 - v) + 2.2 * 4 * v * (1 - v) * 0.9;
  } else {
    const v = (u - bounceU) / (1 - bounceU);
    x = bx + (b[0] - bx) * v;
    y = by + (b[1] - by) * v;
    z = 1.0 * v + 1.1 * 4 * v * (1 - v) * 0.6;
  }
  return [x, y, Math.max(0, z)];
}

// ------------------------------------------------------------- the pictures

type Cam = { path: string; kind: "cctv" | "detector"; size: Pt; north: boolean };

function camOf(path: string): Cam {
  if (path.includes("-det-")) return { path, kind: "detector", size: [1280, 800], north: false };
  return { path, kind: "cctv", size: [2560, 1440], north: !path.endsWith("south") };
}

/** Court metres -> the picture of a camera behind one end (far end at the top). */
function project(cam: Cam, x: number, y: number, z = 0): Pt {
  const [W, H] = cam.size;
  // distance along the court from this camera's end, and across from its left
  const along = cam.north ? 20 - y : y;
  const across = cam.north ? 10 - x : x;
  const v = along / 20;
  const f = (v * 2.2) / (1 + 1.2 * v); // perspective: the far half is squeezed
  const yNear = H * 0.94;
  const yFar = H * 0.23;
  const sy = yNear + (yFar - yNear) * f;
  const half = W * 0.33 + (W * 0.17 - W * 0.33) * f;
  const sx = W / 2 + (across / 10 - 0.5) * 2 * half;
  const pxPerM = (2 * half) / 10;
  return [sx, sy - z * pxPerM];
}

function polyline(cam: Cam, pts: Pt[], steps = 8): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    for (let s = 0; s < steps; s++) {
      const u = s / steps;
      out.push(project(cam, pts[i][0] + (pts[i + 1][0] - pts[i][0]) * u, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * u));
    }
  }
  const l = pts[pts.length - 1];
  out.push(project(cam, l[0], l[1]));
  return out.map(([a, b]) => [Math.round(a * 10) / 10, Math.round(b * 10) / 10]);
}

function staticLayer(cam: Cam) {
  if (cam.kind === "detector") {
    const [W, H] = cam.size;
    return {
      camera: cam.path,
      kind: "detector",
      size: cam.size,
      lines: [[[0, H * 0.78], [W, H * 0.74]]],
      polygons: [
        { role: "wall", label: "WALL", points: [[W * 0.05, H * 0.08], [W * 0.95, H * 0.1], [W * 0.95, H * 0.74], [W * 0.05, H * 0.78]] },
        { role: "box", label: "BOX", points: [[W * 0.62, H * 0.5], [W * 0.92, H * 0.48], [W * 0.92, H * 0.74], [W * 0.62, H * 0.76]] },
      ],
    };
  }
  const svc = 10 - 6.95;
  const svc2 = 10 + 6.95;
  const far = cam.north ? 0 : 20;
  const W = 2560;
  const farL = project(cam, cam.north ? 10 : 0, far);
  const farR = project(cam, cam.north ? 0 : 10, far);
  return {
    camera: cam.path,
    kind: "cctv",
    size: cam.size,
    farEnd: "top",
    mapFlip: !cam.north,
    lines: [
      polyline(cam, [[0, 0], [10, 0], [10, 20], [0, 20], [0, 0]], 12),
      polyline(cam, [[0, 10], [10, 10]]),
      polyline(cam, [[0, svc], [10, svc]]),
      polyline(cam, [[0, svc2], [10, svc2]]),
      polyline(cam, [[5, svc], [5, svc2]], 12),
    ],
    polygons: [
      { role: "wall", label: "BACK GLASS", points: [farL, farR, [farR[0] + W * 0.01, farR[1] - 230], [farL[0] - W * 0.01, farL[1] - 230]] },
      { role: "box", label: "BOX", points: polyline(cam, cam.north ? [[0, 0], [2, 0], [2, 1.5], [0, 1.5], [0, 0]] : [[8, 20], [10, 20], [10, 18.5], [8, 18.5], [8, 20]], 2) },
    ],
  };
}

const r1 = (v: number) => Math.round(v * 10) / 10;

function chunk(cam: Cam, minute: number, until: number) {
  const end = Math.min(minute + MINUTE, until);
  const boxes: unknown[] = [];
  const ball: unknown[] = [];
  const events: unknown[] = [];
  const panel: unknown[] = [];
  const pxPerM = (y: number) => {
    const a = project(cam, 0, y);
    const b = project(cam, 10, y);
    return Math.abs(b[0] - a[0]) / 10;
  };
  if (cam.kind === "cctv") {
    for (let t = minute; t < end; t += 80) {
      const people = PLAYERS.map((p, i) => {
        const [x, y] = playerAt(i, t);
        const [fx, fy] = project(cam, x, y);
        const hgt = 1.8 * pxPerM(y);
        return [r1(fx - hgt * 0.22), r1(fy - hgt), r1(fx + hgt * 0.22), r1(fy), p.label, p.team];
      });
      boxes.push([t, people]);
    }
  }
  for (let t = minute; t < end; t += 40) {
    const b = ballAt(t);
    if (!b) continue;
    if (cam.kind === "cctv") {
      const [x, y] = project(cam, b[0], b[1], b[2]);
      ball.push([t, r1(x), r1(y)]);
    } else {
      // the detector camera looks at the back wall: the ball on the glass
      const [W, H] = cam.size;
      ball.push([t, r1(W * (0.1 + 0.08 * b[0])), r1(H * (0.75 - 0.25 * b[2]))]);
    }
  }
  // hits, bounces and every fourth rally's last ball as an IN / OUT call
  for (let r = rallyOf(minute - RALLY_MS); r.start < end; r = rallyOf(r.end + BREAK_MS)) {
    for (let k = 0; r.start + k * HIT_MS < r.end; k++) {
      const h = hit(r, k);
      const tb = h.t + 0.72 * HIT_MS;
      for (const [t, type] of [[h.t, "shot"], [tb, "bounce"]] as const) {
        if (t < minute || t >= end) continue;
        const b = ballAt(t);
        if (!b) continue;
        const [x, y] =
          cam.kind === "cctv" ? project(cam, b[0], b[1], b[2]) : [cam.size[0] * (0.1 + 0.08 * b[0]), cam.size[1] * (0.75 - 0.25 * b[2])];
        events.push(
          type === "shot"
            ? { t, type, x: r1(x), y: r1(y), label: `${h.kmh} km/h`, detail: h.type, color: "info" }
            : { t, type, x: r1(x), y: r1(y), label: "", detail: "", color: "info" },
        );
      }
    }
    const tc = r.end - 300;
    if (tc >= minute && tc < end) {
      const isIn = r.n % 2 === 0;
      const b = ballAt(tc) ?? [5, 10, 0];
      const [x, y] = cam.kind === "cctv" ? project(cam, b[0], b[1], 0) : [cam.size[0] * 0.7, cam.size[1] * 0.62];
      events.push({
        t: tc,
        type: "call",
        x: r1(x),
        y: r1(y),
        label: isIn ? "IN" : "OUT",
        detail: isIn ? "floor first" : "wall first",
        color: isIn ? "in" : "out",
      });
    }
  }
  if (cam.kind === "cctv") {
    for (let t = minute; t < end; t += 500) {
      const r = rallyOf(t);
      const inRally = t < r.end;
      const k = Math.floor((t - r.start) / HIT_MS);
      const last = inRally ? hit(r, k) : hit(r, Math.floor(RALLY_MS / HIT_MS) - 1);
      const b = ballAt(t);
      const games = r.n % 6;
      const pts = ["0", "15", "30", "40"];
      panel.push([
        t,
        {
          rally_s: inRally ? Math.round((t - r.start) / 100) / 10 : null,
          shots: inRally ? k + 1 : null,
          players: PLAYERS.map((p, i) => {
            const [x, y] = playerAt(i, t);
            return { label: p.label, team: p.team, x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100, dist_m: Math.round(distanceAt(i, t)), kmh: Math.round(speedAt(i, t) * 10) / 10 };
          }),
          ball: b ? { x: Math.round(b[0] * 100) / 100, y: Math.round(b[1] * 100) / 100, z: Math.round(b[2] * 100) / 100 } : null,
          last_shot: { kmh: last.kmh, by: PLAYERS[last.from].label, type: last.type, t: last.t },
          score: `6-4 ${Math.floor(games / 2)}-${games % 3} ${pts[r.n % 4]}-${pts[(r.n + 1) % 4]}`,
        },
      ]);
    }
  }
  return { camera: cam.path, start: minute, end: minute + MINUTE, size: cam.size, boxes, ball, events, panel };
}

// ------------------------------------------------------------- sending

async function put(url: string, body: unknown) {
  const raw = Buffer.from(JSON.stringify(body));
  const data = GZIP ? gzipSync(raw) : raw;
  const res = await fetch(`${BASE}${url}`, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      "Content-Type": "application/json",
      ...(GZIP ? { "Content-Encoding": "gzip" } : {}),
    },
    body: data,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status} ${text}`);
  return { sent: data.length, raw: raw.length };
}

async function sendMinute(cam: Cam, minute: number) {
  const r = await put(`/api/overlay/agent/${cam.path}/chunk/${minute}`, chunk(cam, minute, Date.now()));
  return r;
}

async function main() {
  if (!TOKEN) throw new Error("no DRAWN_AGENT_TOKEN or PUBLISH_PASS in the environment (.env.local)");
  const now = Date.now();
  const m0 = Math.floor(now / MINUTE) * MINUTE;
  for (const path of CAMERAS) {
    const cam = camOf(path);
    await put(`/api/overlay/agent/${cam.path}/static`, staticLayer(cam));
    let sent = 0;
    let raw = 0;
    for (let m = m0 - (MINUTES - 1) * MINUTE; m <= m0; m += MINUTE) {
      const r = await sendMinute(cam, m);
      sent += r.sent;
      raw += r.raw;
    }
    console.log(`${cam.path}: static + ${MINUTES} minutes (${Math.round(raw / 1024)} KB JSON, ${Math.round(sent / 1024)} KB sent)`);
  }
  const st = await fetch(`${BASE}/api/overlay/agent/stream?path=${CAMERAS[0]}`, { headers: { Authorization: `Bearer ${TOKEN}` } });
  console.log(`stream ${CAMERAS[0]}:`, await st.text());
  if (!WATCH) return;
  console.log("sending the current minute every 3 s (Ctrl+C stops)");
  for (;;) {
    await new Promise((r) => setTimeout(r, 3000));
    const t = Date.now();
    const m = Math.floor(t / MINUTE) * MINUTE;
    for (const path of CAMERAS) {
      const cam = camOf(path);
      // a minute that just ended gets its last few seconds too
      if (t - m < 5000) await sendMinute(cam, m - MINUTE).catch((e) => console.error(String(e)));
      await sendMinute(cam, m).catch((e) => console.error(String(e)));
    }
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
