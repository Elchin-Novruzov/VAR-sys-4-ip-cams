/** Drawings and analytics over the replay video, in the browser: the cache
 *  of what the court PC uploaded (lib/overlay.ts serves it) and the canvas
 *  drawing. components/overlay-canvas.tsx runs it once per frame.
 *
 *  Every time here is on the camera's OWN recording clock: the canvas takes
 *  the frame on screen (court clock) and subtracts the camera's Align offset
 *  before asking. Browser only. */

import { fmtClock } from "./time";
import { translate, type Vars } from "./i18n/translate";
import type { Lang } from "./i18n/langs";
import type {
  OverlayAvailability,
  OverlayChunk,
  OverlayEvent,
  OverlayPanel,
  OverlayPerson,
  OverlayStatic,
} from "./types";

const MINUTE = 60_000;
/** A minute this close to now may still grow (the PC re-sends it). */
const RECENT_MS = 120_000;
const REFRESH_RECENT_MS = 5_000;
const REFRESH_OLD_MS = 60_000;
const RETRY_MS = 5_000;
/** Minutes further than this from the moment shown are dropped from memory. */
const KEEP_MS = 10 * MINUTE;

/** What the spec asks for, in ms. */
export const BOX_WITHIN = 200;
export const BALL_WITHIN = 150;
/** A ball sample up to this far after the frame still counts as that frame's (half a 25 fps frame). */
export const BALL_AHEAD = 20;
export const TRAIL_MS = 600;
export const EVENTS_MS = 2000;
export const PANEL_WITHIN = 1500;

export type OverlayView = {
  boxes: [number, OverlayPerson[]][];
  ball: [number, number, number][];
  events: OverlayEvent[];
  panel: [number, OverlayPanel][];
  size: [number, number] | null;
};

type Entry = { data: OverlayChunk | null; at: number; etag: string | null };

/** One camera's uploads, fetched a minute at a time around the moment on
 *  screen (the minute before, the minute, the minute after). */
class OverlayStore {
  static: OverlayStatic | null = null;
  /** Bumps whenever something new arrived; the canvas redraws on it. */
  version = 0;
  private minutes = new Map<number, Entry>();
  private inflight = new Set<number>();
  private failedAt = 0;
  private merged: { key: string; view: OverlayView } | null = null;

  constructor(readonly camera: string) {}

  /** Starts the fetches the moment `t` needs (never waits for them). */
  ensure(t: number, avail: OverlayAvailability | undefined) {
    const now = Date.now();
    if (now - this.failedAt < RETRY_MS) return;
    const m = Math.floor(t / MINUTE) * MINUTE;
    for (const k of [m, m - MINUTE, m + MINUTE]) {
      if (this.inflight.has(k)) continue;
      const e = this.minutes.get(k);
      const recent = k + MINUTE > now - RECENT_MS;
      if (e) {
        // a minute outside the uploaded span stays empty; one still growing is asked again
        const uploaded = !!avail && avail.first !== null && avail.last !== null && k < avail.last && k + MINUTE > avail.first;
        if (!recent && !uploaded && !e.data) continue;
        if (now - e.at < (recent ? REFRESH_RECENT_MS : REFRESH_OLD_MS)) continue;
      }
      void this.fetchMinute(k);
    }
    for (const k of this.minutes.keys()) if (Math.abs(k - m) > KEEP_MS) this.minutes.delete(k);
  }

  private async fetchMinute(k: number) {
    this.inflight.add(k);
    const prev = this.minutes.get(k);
    try {
      const res = await fetch(`/api/overlay/${encodeURIComponent(this.camera)}?from=${k}&to=${k + MINUTE}`, {
        cache: "no-store",
        headers: prev?.etag ? { "If-None-Match": prev.etag } : undefined,
      });
      if (res.status === 304 && prev) {
        prev.at = Date.now();
        return;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const d = (await res.json()) as { static: OverlayStatic | null; chunks: OverlayChunk[] };
      this.minutes.set(k, { data: d.chunks.find((c) => c.start === k) ?? null, at: Date.now(), etag: res.headers.get("ETag") });
      this.static = d.static;
      this.version++;
    } catch {
      this.failedAt = Date.now();
    } finally {
      this.inflight.delete(k);
    }
  }

  /** The three minutes around `t`, merged and in time order. */
  view(t: number): OverlayView {
    const m = Math.floor(t / MINUTE) * MINUTE;
    const key = `${m}|${this.version}`;
    if (this.merged?.key === key) return this.merged.view;
    const cs = [m - MINUTE, m, m + MINUTE]
      .map((k) => this.minutes.get(k)?.data)
      .filter((c): c is OverlayChunk => !!c);
    const byT = (a: [number, ...unknown[]], b: [number, ...unknown[]]) => a[0] - b[0];
    const view: OverlayView = {
      boxes: cs.flatMap((c) => c.boxes ?? []).sort(byT),
      ball: cs.flatMap((c) => c.ball ?? []).sort(byT),
      events: cs.flatMap((c) => c.events ?? []).sort((a, b) => a.t - b.t),
      panel: cs.flatMap((c) => c.panel ?? []).sort(byT),
      size: cs.find((c) => c.size)?.size ?? null,
    };
    this.merged = { key, view };
    return view;
  }
}

const stores = new Map<string, OverlayStore>();
/** One store per camera, shared by its two canvases (drawings and analytics). */
export function overlayStore(camera: string): OverlayStore {
  let s = stores.get(camera);
  if (!s) stores.set(camera, (s = new OverlayStore(camera)));
  return s;
}

/** Index of the last entry whose time is <= t, or -1. */
function lastAtOrBefore<T>(a: readonly T[], t: number, time: (x: T) => number): number {
  let lo = 0;
  let hi = a.length - 1;
  let k = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (time(a[mid]) <= t) {
      k = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return k;
}

// ------------------------------------------------------------------ colours

export type OverlayColors = {
  line: string;
  wall: string;
  box: string;
  teamN: string;
  teamS: string;
  teamNone: string;
  ball: string;
  in: string;
  out: string;
  info: string;
  ink: string;
  card: string;
  cardLine: string;
  floor: string;
  text: string;
  muted: string;
  display: string;
  sans: string;
};

/** The brand tokens of app/globals.css (:root), read once per canvas. */
export function readColors(): OverlayColors {
  const cs = getComputedStyle(document.documentElement);
  const v = (name: string, fallback: string) => cs.getPropertyValue(name).trim() || fallback;
  return {
    line: v("--ov-line", "rgba(255,255,255,0.7)"),
    wall: v("--ov-wall", "#ff9f43"),
    box: v("--ov-box", "#2ee6d6"),
    teamN: v("--ov-team-n", "#ceff65"),
    teamS: v("--ov-team-s", "#ff7ad9"),
    teamNone: v("--ov-team-none", "#f4f4f1"),
    ball: v("--ball", "#f3ea5d"),
    in: v("--ov-in", "#3ddc84"),
    out: v("--ov-out", "#ff3b3b"),
    info: v("--text", "#f4f4f1"),
    ink: v("--ov-ink", "#080908"),
    card: v("--ov-card", "rgba(8,9,8,0.74)"),
    cardLine: v("--ov-card-line", "rgba(255,255,255,0.12)"),
    floor: "#173f73",
    text: v("--text", "#f4f4f1"),
    muted: v("--muted", "#9b9b98"),
    display: v("--font-inter", "system-ui") + ", system-ui, sans-serif",
    sans: v("--font-inter", "system-ui") + ", system-ui, sans-serif",
  };
}

const teamColor = (c: OverlayColors, team: string) => (team === "N" ? c.teamN : team === "S" ? c.teamS : c.teamNone);
const eventColor = (c: OverlayColors, e: OverlayEvent, fallback: string) =>
  e.color === "in" ? c.in : e.color === "out" ? c.out : fallback;

// ------------------------------------------------------------------ helpers

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** A text chip; (x, y) = its bottom-left corner. Returns its width. */
function chip(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, u: number, bg: string, fg: string, font: string) {
  ctx.font = font;
  const pad = 4 * u;
  const h = 16 * u;
  const w = ctx.measureText(text).width + pad * 2;
  ctx.fillStyle = bg;
  roundRect(ctx, x, y - h, w, h, 4 * u);
  ctx.fill();
  ctx.fillStyle = fg;
  ctx.textBaseline = "middle";
  ctx.fillText(text, x + pad, y - h / 2 + 0.5 * u);
  return w;
}

function fit(ctx: CanvasRenderingContext2D, text: string, max: number) {
  if (ctx.measureText(text).width <= max) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(s + "…").width > max) s = s.slice(0, -1);
  return s + "…";
}

// ------------------------------------------------------------------ drawings

/** The court's computer sends the reason of a call in English ("GLASS FIRST · fixed by the players (was OUT)"). A Russian or
 *  Azerbaijani visitor reads it in the words both websites use (padel_analytics/inout/WORDS_RU_AZ.md); a part that is not
 *  in the list stays as it came. */
const FLOOR = { ru: "сначала пол", az: "əvvəl yerə dəydi" };
const GLASS = { ru: "сначала стекло", az: "əvvəl şüşəyə dəydi" };
const REASONS: Record<string, { ru: string; az: string }> = {
  FLOOR,
  "FLOOR FIRST": FLOOR,
  "GLASS FIRST": GLASS,
  "WALL FIRST": GLASS,
  "WALL FIRST (INFERRED)": GLASS,
  "WALL FIRST (VX-SUSPECT)": GLASS,
  "DOUBLE BOUNCE": { ru: "два отскока", az: "iki dəfə yerə dəydi" },
  "the players: not a call": { ru: "игроки: не считается", az: "oyunçular: nə IN, nə OUT" },
  "both cameras agree": { ru: "решения обеих камер совпали", az: "iki kamerada eyni qərar" },
  "decided by this camera": { ru: "решение по этой камере", az: "qərarı bu kamera verdi" },
  "fixed by the players (was IN)": { ru: "исправлено игроками (было IN)", az: "oyunçular düzəltdi (əvvəl IN idi)" },
  "fixed by the players (was OUT)": { ru: "исправлено игроками (было OUT)", az: "oyunçular düzəltdi (əvvəl OUT idi)" },
};
export const reasonWords = (lang: Lang, detail: string) =>
  lang === "en" ? detail : detail.split(" · ").map((x) => REASONS[x]?.[lang] ?? x).join(" · ");

export type SceneArgs = {
  /** Canvas size in CSS px (before the zoom transform). */
  w: number;
  h: number;
  /** CSS px per screen px: 1 / zoom, so lines and labels keep their size when zoomed. */
  u: number;
  /** The picture inside the element (object-fit: contain). */
  rect: { x: number; y: number; w: number; h: number };
  st: OverlayStatic | null;
  view: OverlayView;
  /** The frame on screen, camera clock (ms). */
  t: number;
  colors: OverlayColors;
  /** The visitor's language: the reason under IN / OUT. */
  lang: Lang;
};

/** The Drawings layer: court lines, the wall and the box, people, the ball
 *  and its trail, bounces / shots / calls of the last two seconds. */
export function drawScene(ctx: CanvasRenderingContext2D, a: SceneArgs) {
  const { u, rect, st, view, t, colors: c, lang } = a;
  const size = st?.size ?? view.size;
  if (!size) return;
  const sx = rect.w / size[0];
  const sy = rect.h / size[1];
  const X = (x: number) => rect.x + x * sx;
  const Y = (y: number) => rect.y + y * sy;
  const small = `600 ${11 * u}px ${c.sans}`;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  // the picture only: nothing drawn over the letterbox bars
  ctx.save();
  ctx.beginPath();
  ctx.rect(rect.x, rect.y, rect.w, rect.h);
  ctx.clip();

  if (st) {
    ctx.strokeStyle = c.line;
    ctx.lineWidth = 1.5 * u;
    for (const line of st.lines) {
      if (line.length < 2) continue;
      ctx.beginPath();
      line.forEach(([x, y], i) => (i ? ctx.lineTo(X(x), Y(y)) : ctx.moveTo(X(x), Y(y))));
      ctx.stroke();
    }
    for (const g of st.polygons) {
      if (g.role === "wall" && st.kind !== "detector") continue;
      if (g.points.length < 2) continue;
      ctx.beginPath();
      g.points.forEach(([x, y], i) => (i ? ctx.lineTo(X(x), Y(y)) : ctx.moveTo(X(x), Y(y))));
      ctx.closePath();
      const col = g.role === "wall" ? c.wall : g.role === "box" ? c.box : c.line;
      if (g.role !== "court") {
        ctx.globalAlpha = 0.13;
        ctx.fillStyle = col;
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      ctx.strokeStyle = col;
      ctx.lineWidth = (g.role === "court" ? 1.5 : 2) * u;
      ctx.setLineDash(g.role === "box" ? [7 * u, 5 * u] : []);
      ctx.stroke();
      ctx.setLineDash([]);
      if (g.label && g.role === "box") {
        const xs = g.points.map((p) => X(p[0]));
        const ys = g.points.map((p) => Y(p[1]));
        chip(ctx, g.label, Math.min(...xs) + 3 * u, Math.min(...ys) + 19 * u, u, col, c.ink, small);
      }
    }
  }

  // people: the sample nearest the frame, within 0.2 s
  const bs = view.boxes;
  let i = lastAtOrBefore(bs, t, (s) => s[0]);
  if (i + 1 < bs.length && (i < 0 || bs[i + 1][0] - t < t - bs[i][0])) i += 1;
  if (i >= 0 && Math.abs(bs[i][0] - t) <= BOX_WITHIN) {
    for (const [x0, y0, x1, y1, label, team] of bs[i][1]) {
      const col = teamColor(c, team);
      const l = X(Math.min(x0, x1));
      const tp = Y(Math.min(y0, y1));
      ctx.strokeStyle = col;
      ctx.lineWidth = 2 * u;
      ctx.strokeRect(l, tp, Math.abs(X(x1) - X(x0)), Math.abs(Y(y1) - Y(y0)));
      if (label) chip(ctx, label, l - 1 * u, tp - 1 * u, u, col, c.ink, small);
    }
  }

  // bounces, shots and calls of the last two seconds, fading
  const ev = view.events;
  for (let k = lastAtOrBefore(ev, t, (e) => e.t); k >= 0 && t - ev[k].t <= EVENTS_MS; k--) {
    const e = ev[k];
    const age = (t - e.t) / EVENTS_MS;
    const has = e.x !== null && e.y !== null;
    const ex = has ? X(e.x as number) : rect.x + rect.w / 2;
    const ey = has ? Y(e.y as number) : rect.y + 56 * u;
    ctx.globalAlpha = 1 - age * 0.75;
    if (e.type === "bounce" && has) {
      ctx.strokeStyle = eventColor(c, e, c.ball);
      ctx.lineWidth = 2.5 * u;
      ctx.beginPath();
      ctx.arc(ex, ey, (8 + 14 * age) * u, 0, Math.PI * 2);
      ctx.stroke();
    } else if (e.type === "shot") {
      if (e.label) chip(ctx, e.label, ex + 8 * u, ey - 10 * u, u, c.card, eventColor(c, e, c.text), small);
    } else if (e.type === "call") {
      const col = e.color === "info" ? c.text : eventColor(c, e, c.text);
      if (has) {
        ctx.strokeStyle = col;
        ctx.lineWidth = 3 * u;
        ctx.beginPath();
        ctx.arc(ex, ey, 11 * u, 0, Math.PI * 2);
        ctx.stroke();
      }
      const word = e.label || (e.color === "in" ? "IN" : e.color === "out" ? "OUT" : "");
      ctx.font = `700 ${30 * u}px ${c.display}`;
      ctx.textBaseline = "alphabetic";
      ctx.textAlign = "center";
      // above the ring, clear of the contact point and the ball; below it when that is off the picture
      const bx = Math.min(rect.x + rect.w - 50 * u, Math.max(rect.x + 50 * u, ex));
      const by = ey - 36 * u >= rect.y + 32 * u ? ey - 36 * u : ey + 46 * u;
      ctx.lineWidth = 4 * u;
      ctx.strokeStyle = c.ink;
      ctx.strokeText(word, bx, by);
      ctx.fillStyle = col;
      ctx.fillText(word, bx, by);
      if (e.detail) {
        ctx.font = `600 ${12 * u}px ${c.sans}`;
        ctx.lineWidth = 3 * u;
        const why = reasonWords(lang, e.detail);
        ctx.strokeText(why, bx, by + 15 * u);
        ctx.fillStyle = c.text;
        ctx.fillText(why, bx, by + 15 * u);
      }
      ctx.textAlign = "left";
    }
  }
  ctx.globalAlpha = 1;

  // the ball last, over everything else: its trail of the last 0.6 s, and where it is (within 0.15 s)
  const ball = view.ball;
  // the sample of this frame: the latest one at or before it, or the next one when that is nearer and
  // within half a frame (the PC's times and the frame's can differ by a few ms; strictly "at or before"
  // then shows the previous frame's ball)
  let j = lastAtOrBefore(ball, t, (p) => p[0]);
  if (j + 1 < ball.length && ball[j + 1][0] - t <= BALL_AHEAD && (j < 0 || ball[j + 1][0] - t < t - ball[j][0])) j += 1;
  if (j >= 0) {
    ctx.strokeStyle = c.ball;
    ctx.lineWidth = 3 * u;
    for (let k = j; k > 0 && t - ball[k - 1][0] <= TRAIL_MS; k--) {
      const [ta, xa, ya] = ball[k - 1];
      const [tb, xb, yb] = ball[k];
      if (tb - ta > 250) continue; // a gap in the track: no line across it
      ctx.globalAlpha = Math.min(1, Math.max(0.05, 1 - (t - tb) / TRAIL_MS)) * 0.75;
      ctx.beginPath();
      ctx.moveTo(X(xa), Y(ya));
      ctx.lineTo(X(xb), Y(yb));
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    const [tb, xb, yb] = ball[j];
    if (t - tb <= BALL_WITHIN) {
      ctx.beginPath();
      ctx.arc(X(xb), Y(yb), 5 * u, 0, Math.PI * 2);
      ctx.fillStyle = c.ball;
      ctx.fill();
      ctx.lineWidth = 1.5 * u;
      ctx.strokeStyle = c.ink;
      ctx.stroke();
    }
  }

  ctx.globalAlpha = 1;
  ctx.restore();
}

// ------------------------------------------------------------------ analytics

export type HudArgs = {
  /** The tile, CSS px (not zoomed: the analytics stay put in a corner). */
  w: number;
  h: number;
  st: OverlayStatic | null;
  view: OverlayView;
  t: number;
  /** The camera's Align offset: times shown are on the court clock. */
  offsetMs: number;
  colors: OverlayColors;
  /** The visitor's language: the card's words (the canvas redraws when it changes, components/overlay-canvas.tsx). */
  lang: Lang;
};

/** Clear of the camera label (top left), the zoom buttons (top right), the
 *  Live / Replay badge (bottom left) and the full-screen button (bottom right). */
const TOP_LEFT = 38;
const TOP_RIGHT = 56;
const BOTTOM = 50;

function card(ctx: CanvasRenderingContext2D, c: OverlayColors, x: number, y: number, w: number, h: number) {
  roundRect(ctx, x, y, w, h, 8);
  ctx.fillStyle = c.card;
  ctx.fill();
  ctx.strokeStyle = c.cardLine;
  ctx.lineWidth = 1;
  ctx.stroke();
}

/** The Analytics layer: a top-down court with the players and the ball, and
 *  the rally card; on a detector camera, its last IN / OUT call. */
export function drawHud(ctx: CanvasRenderingContext2D, a: HudArgs) {
  const { w, h, st, view, t, offsetMs, colors: c, lang } = a;
  const L = (key: Parameters<typeof translate>[1], vars?: Vars) => translate(lang, key, vars);
  // a small tile (a phone, three or more cameras): smaller text, a shorter card
  const compact = w < 320 || h < 200;
  const fs = compact ? 10 : w < 420 ? 11 : 12;
  const font = `500 ${fs}px ${c.sans}`;
  const bold = `700 ${fs}px ${c.sans}`;
  const lh = fs + 5;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";

  if (st?.kind === "detector") {
    const ev = view.events;
    let k = lastAtOrBefore(ev, t, (e) => e.t);
    while (k >= 0 && ev[k].type !== "call") k--;
    if (k < 0) return;
    const e = ev[k];
    const col = e.color === "in" ? c.in : e.color === "out" ? c.out : c.text;
    const word = e.label || (e.color === "in" ? "IN" : e.color === "out" ? "OUT" : L("ov.call"));
    const cw = Math.min(Math.max(140, w * 0.34), 240, w - 16);
    const ch = 30 + lh * (e.detail ? 2 : 1) + 8;
    if (h < TOP_LEFT + ch + BOTTOM - 20) return;
    card(ctx, c, 8, TOP_LEFT, cw, ch);
    ctx.font = `600 ${22}px ${c.display}`;
    ctx.fillStyle = col;
    ctx.fillText(word, 16, TOP_LEFT + 20);
    ctx.font = font;
    ctx.fillStyle = c.muted;
    const ago = Math.max(0, Math.round((t - e.t) / 1000));
    ctx.fillText(fit(ctx, L("ov.lastCall", { clock: fmtClock(e.t + offsetMs), n: ago }), cw - 16), 16, TOP_LEFT + 30 + lh / 2 + 2);
    if (e.detail) {
      ctx.fillStyle = c.text;
      ctx.fillText(fit(ctx, reasonWords(lang, e.detail), cw - 16), 16, TOP_LEFT + 30 + lh * 1.5 + 2);
    }
    return;
  }

  const ps = view.panel;
  const i = lastAtOrBefore(ps, t, (p) => p[0]);
  const p = i >= 0 && t - ps[i][0] <= PANEL_WITHIN ? ps[i][1] : null;
  if (!p) {
    ctx.font = font;
    chip(ctx, L("ov.noAnalytics"), 8, TOP_LEFT + 18, 1, c.card, c.muted, font);
    return;
  }

  // the court from above: 10 m across, 20 m long, the net at 10 m
  const pad = 6;
  const room = h - TOP_RIGHT - BOTTOM - pad * 2;
  const mw = Math.min(w * 0.25, room / 2, 200);
  let mapLeft = w;
  if (mw >= 44) {
    const mh = mw * 2;
    const x0 = w - 8 - pad - mw;
    const y0 = TOP_RIGHT + pad;
    mapLeft = x0 - pad;
    card(ctx, c, x0 - pad, y0 - pad, mw + pad * 2, mh + pad * 2);
    // the court as seen from the camera's end: mapFlip = y 20 at the top (the camera at the y 0 end),
    // else y 0 at the top; turned round, not mirrored, so x 0 is on the left only when y 20 is at the top
    // (court metres right-handed: x grows to the right looking from y 0 towards y 20)
    const flip = st?.mapFlip === true;
    const cx = (x: number) => Math.min(10, Math.max(0, x));
    const cy = (y: number) => Math.min(20, Math.max(0, y));
    const MX = (x: number) => x0 + ((flip ? cx(x) : 10 - cx(x)) / 10) * mw;
    const MY = (y: number) => y0 + ((flip ? 20 - cy(y) : cy(y)) / 20) * mh;
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = c.floor;
    ctx.fillRect(x0, y0, mw, mh);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = c.line;
    ctx.lineWidth = 1;
    ctx.strokeRect(x0, y0, mw, mh);
    ctx.beginPath();
    for (const sy of [10 - 6.95, 10 + 6.95]) {
      ctx.moveTo(x0, MY(sy));
      ctx.lineTo(x0 + mw, MY(sy));
    }
    ctx.moveTo(MX(5), MY(10 - 6.95));
    ctx.lineTo(MX(5), MY(10 + 6.95));
    ctx.stroke();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = c.text;
    ctx.beginPath();
    ctx.moveTo(x0 - 2, MY(10));
    ctx.lineTo(x0 + mw + 2, MY(10));
    ctx.stroke();
    const r = Math.max(3, mw * 0.05);
    ctx.font = `700 ${Math.max(9, Math.min(11, mw / 7))}px ${c.sans}`;
    for (const pl of p.players) {
      const px = MX(pl.x);
      const py = MY(pl.y);
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fillStyle = teamColor(c, pl.team);
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = c.ink;
      ctx.stroke();
      if (mw >= 64 && pl.label) {
        const right = px < x0 + mw * 0.6;
        ctx.textAlign = right ? "left" : "right";
        ctx.lineWidth = 3;
        ctx.strokeText(pl.label, px + (right ? r + 2 : -r - 2), py);
        ctx.fillStyle = c.text;
        ctx.fillText(pl.label, px + (right ? r + 2 : -r - 2), py);
        ctx.textAlign = "left";
      }
    }
    if (p.ball) {
      ctx.beginPath();
      ctx.arc(MX(p.ball.x), MY(p.ball.y), Math.max(2.5, r * 0.7), 0, Math.PI * 2);
      ctx.fillStyle = c.ball;
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = c.ink;
      ctx.stroke();
    }
  }

  // the rally card: time, shots, the last shot, each player's distance, the score
  const lines: { text: string; col: string; font: string }[] = [];
  const shots = p.shots !== null ? (p.shots === 1 ? L("ov.shot1") : L("ov.shots", { n: p.shots })) : null;
  const rally = p.rally_s !== null ? L("ov.rallyS", { s: p.rally_s.toFixed(1) }) : shots ? L("ov.rally") : L("ov.between");
  lines.push({ text: shots ? `${rally} · ${shots}` : rally, col: c.text, font: bold });
  if (p.last_shot) {
    const ls = p.last_shot;
    const parts = [ls.kmh !== null ? `${Math.round(ls.kmh)} ${L("u.kmh")}` : null, ls.by || null, ls.type || null].filter(Boolean);
    if (parts.length) lines.push({ text: compact ? parts.slice(0, 2).join(" · ") : L("ov.lastShot", { parts: parts.join(" · ") }), col: c.text, font });
  }
  const withDist = compact ? [] : p.players.filter((pl) => pl.dist_m !== null);
  for (let k = 0; k < withDist.length; k += 2) {
    const two = withDist.slice(k, k + 2).map((pl) => `${pl.label || "?"} ${Math.round(pl.dist_m as number)} ${L("u.m")}`);
    lines.push({ text: two.join("   "), col: c.muted, font });
  }
  if (p.score) lines.push({ text: p.score, col: c.ball, font: bold });
  const maxW = Math.min(240, mapLeft - 16, w - 16, compact ? w * 0.55 : Infinity);
  const fitLines = Math.max(0, Math.floor((h - TOP_LEFT - BOTTOM - 8) / lh));
  const shown = lines.slice(0, fitLines);
  if (!shown.length || maxW < 70) return;
  let cw = 0;
  for (const l of shown) {
    ctx.font = l.font;
    cw = Math.max(cw, ctx.measureText(l.text).width);
  }
  cw = Math.min(maxW, cw + 16);
  card(ctx, c, 8, TOP_LEFT, cw, shown.length * lh + 8);
  shown.forEach((l, k) => {
    ctx.font = l.font;
    ctx.fillStyle = l.col;
    ctx.fillText(fit(ctx, l.text, cw - 16), 16, TOP_LEFT + 4 + lh * k + lh / 2);
  });
}
