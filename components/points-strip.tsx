"use client";

import { Box, ChevronsLeft, ChevronsRight, Crosshair, Trophy } from "lucide-react";
import type { MarkCall, MarkPoint } from "@/lib/types";

/** A call or a point of the court PC's marks (lib/marks.ts) on the console's court clock: `at` = its time on
 *  its camera's recording clock + that camera's Align offset. A point's `start` is where its replay begins:
 *  LEAD_MS before the call that decided it (a tapped point: before its last call, else 6 s before the tap). */
export type CourtCall = MarkCall & { at: number; sideName: string; run?: string };
/** `run`: the court PC's game the point belongs to (its point page is /court/#/game/<run>/point/<n>). */
export type CourtPoint = MarkPoint & { at: number; start: number; contact: number | null; sideName: string; run: string };

export const LEAD_MS = 4000;
/** "Previous" restarts the point on screen once it is this far in (a media player's previous). */
const RESTART_MS = 1500;
/** The verdict shows from just before a contact until this long after it. */
const VERDICT_BEFORE_MS = 600;
const VERDICT_AFTER_MS = 2500;
/** "Contact" finds a call this close to the moment on screen. */
const CONTACT_NEAR_MS = 6000;

const KIND: Record<MarkCall["kind"], string> = { in: "floor bounce", wall: "glass first", double: "two bounces" };

export function sideLabel(sides: Record<string, string>, side: number | null): string {
  if (side === null) return "";
  const n = (sides[String(side)] ?? "").trim();
  if (!n) return `side ${side}`;
  return n.length <= 2 ? n.toUpperCase() : n;
}

/** The point on screen: the last one whose replay has begun (null: before the first). */
export function pointAt(points: CourtPoint[], wall: number | null): number {
  if (wall === null) return -1;
  let i = -1;
  for (let k = 0; k < points.length; k++) if (points[k].start <= wall + 500) i = k;
  return i;
}
export function nextPoint(points: CourtPoint[], wall: number | null): CourtPoint | null {
  if (wall === null) return points[0] ?? null;
  return points.find((p) => p.start > wall + 500) ?? null;
}
export function prevPoint(points: CourtPoint[], wall: number | null): CourtPoint | null {
  if (wall === null) return null;
  let best: CourtPoint | null = null;
  for (const p of points) if (p.start < wall - RESTART_MS) best = p;
  return best;
}
/** The call whose verdict belongs on screen now, or null. */
export function verdictAt(calls: CourtCall[], wall: number | null): CourtCall | null {
  if (wall === null) return null;
  let best: CourtCall | null = null;
  for (const c of calls) {
    if (c.at - VERDICT_BEFORE_MS <= wall && wall <= c.at + VERDICT_AFTER_MS) {
      if (!best || Math.abs(c.at - wall) < Math.abs(best.at - wall)) best = c;
    }
  }
  return best;
}
/** Where "Contact" goes: inside a point's replay (from its start to 3 s after its contact), the call that decided
 *  it; elsewhere the call nearest the moment on screen; else the point's deciding call. */
export function contactFor(calls: CourtCall[], point: CourtPoint | null, wall: number | null): CourtCall | null {
  if (wall === null) return null;
  if (point && point.key && point.contact !== null && point.start <= wall && wall <= point.contact + 3000) {
    const own = calls.find((c) => c.key === point.key);
    if (own) return own;
  }
  let best: CourtCall | null = null;
  for (const c of calls) {
    const d = Math.abs(c.at - wall);
    if (d <= CONTACT_NEAR_MS && (!best || d < Math.abs(best.at - wall))) best = c;
  }
  if (best) return best;
  if (point && point.key) return calls.find((c) => c.key === point.key) ?? null;
  return null;
}

export function verdictText(c: CourtCall, labelOf: (path: string) => string): { head: string; how: string } {
  const how =
    c.how === "agree" ? "both cameras agree" : c.how === "disagree" && c.by ? `${labelOf(c.by)} decided` : "one camera";
  return {
    head: `${c.call} · ${KIND[c.kind]}${c.sideName ? ` · ${c.sideName}` : ""}`,
    how: c.corrected ? `${how} · fixed by the players` : how,
  };
}

export function pointText(p: CourtPoint): string {
  const how = p.why === "tap" ? "tapped +1" : `OUT ${p.kind === "double" ? "two bounces" : "glass first"}${p.sideName ? ` ${p.sideName}` : ""}`;
  return how;
}

/** The game's points from the court PC (only while it sent some for the stretch on the bar): the point on
 *  screen, previous / next point (each replayed from LEAD_MS before its deciding contact), the verdict of the
 *  call on screen, and "Contact" -- stop on that call's frame. */
export function PointsStrip({
  points,
  calls,
  wall,
  ready,
  labelOf,
  onGo,
  onContact,
  hideShort = false,
}: {
  points: CourtPoint[];
  calls: CourtCall[];
  wall: number | null;
  ready: boolean;
  labelOf: (path: string) => string;
  onGo: (p: CourtPoint) => void;
  onContact: (c: CourtCall) => void;
  /** A phone on its side, or a small one upright (under 640 px tall), has room for one strip: hidden there while
   *  the incident strip shows. */
  hideShort?: boolean;
}) {
  const i = pointAt(points, wall);
  const cur = i >= 0 ? points[i] : null;
  const prev = prevPoint(points, wall);
  const next = nextPoint(points, wall);
  const verdict = verdictAt(calls, wall);
  const contact = contactFor(calls, cur, wall);
  const v = verdict ? verdictText(verdict, labelOf) : null;
  return (
    <div
      className={`controls-row no-scrollbar flex items-center gap-1 text-sm overflow-x-auto ${hideShort ? "short:!hidden [@media(max-height:640px)]:!hidden" : ""}`}
      role="group"
      aria-label="points"
    >
      <span className="pill pill-quiet !py-1 max-[399px]:!hidden" title="the point on screen, of the points on the bar">
        <Trophy className="h-3 w-3" aria-hidden />
        <span className="tabular-nums">
          {i >= 0 ? i + 1 : "–"}/{points.length}
        </span>
      </span>
      <button
        className="!min-h-9 !min-w-9 !px-1.5"
        onClick={() => prev && onGo(prev)}
        disabled={!ready || !prev}
        aria-label="previous point"
        title="previous point (P)"
      >
        <ChevronsLeft className="icon" aria-hidden />
      </button>
      <button
        className="!min-h-9 !px-2 inline-flex items-center gap-1.5 min-w-0 max-w-[60vw] sm:max-w-none"
        onClick={() => cur && onGo(cur)}
        disabled={!ready || !cur}
        title={cur ? `replay point ${cur.n} from ${LEAD_MS / 1000} s before its contact` : undefined}
        aria-label={cur ? `point ${cur.n}: ${cur.team_name}, ${pointText(cur)}, ${cur.score}` : "no point yet"}
      >
        {v && verdict ? (
          <>
            <span className={`call-chip ${verdict.call === "IN" ? "is-in" : "is-out"}`}>{verdict.call}</span>
            <span className="truncate">
              {v.head.slice(verdict.call.length + 3)}
              <span className="muted max-sm:!hidden"> · {v.how}</span>
            </span>
          </>
        ) : cur ? (
          <>
            <span className="font-semibold tabular-nums">#{cur.n}</span>
            <span className="truncate">
              {cur.team_name} <span className="muted max-[479px]:!hidden">· {pointText(cur)} ·</span>{" "}
              <span className="font-semibold tabular-nums">{cur.score}</span>
            </span>
          </>
        ) : (
          <span className="muted">before the first point</span>
        )}
      </button>
      <button
        className="!min-h-9 !min-w-9 !px-1.5"
        onClick={() => next && onGo(next)}
        disabled={!ready || !next}
        aria-label="next point"
        title="next point (N)"
      >
        <ChevronsRight className="icon" aria-hidden />
      </button>
      <span className="flex-1" />
      {cur && (
        // the point on screen in 3D, on the court part of the site (one website, 2026-12-09): the night analysis'
        // 3D, or the 3D of its call made there and then. A new tab, so this replay keeps its place.
        <a
          className="btn !min-h-9 !min-w-9 !px-2 inline-flex items-center gap-1"
          href={`/court/#/game/${encodeURIComponent(cur.run)}/point/${cur.n}`}
          target="_blank"
          rel="noopener"
          aria-label={`point ${cur.n} in 3D`}
          title={`Point ${cur.n} in 3D (the court system's page, a new tab)`}
        >
          <Box className="icon" aria-hidden />
          <span>3D</span>
        </a>
      )}
      <button
        className="!min-h-9 !min-w-9 !px-2 inline-flex items-center gap-1"
        onClick={() => contact && onContact(contact)}
        disabled={!ready || !contact}
        aria-label="go to the contact"
        title="Stop on the ball's contact with the glass or the floor (C)"
      >
        <Crosshair className="icon" aria-hidden />
        <span className="hidden sm:inline">Contact</span>
      </button>
    </div>
  );
}
