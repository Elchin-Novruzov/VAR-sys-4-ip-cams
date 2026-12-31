"use client";

import { Box, ChevronsLeft, ChevronsRight, Crosshair, ExternalLink, Trophy } from "lucide-react";
import type { CourtMarks, MarkCall, MarkPoint } from "@/lib/types";
import { useT } from "@/lib/i18n/client";
import type { Key } from "@/lib/i18n/dictionary";
import type { TFn } from "@/lib/i18n/translate";
import { teamName } from "@/lib/team-name";
import { pointScore } from "@/lib/touched-points";
import { useCourtSite, useSiteMode } from "./site-mode";

/** A call or a point of the court PC's marks (lib/marks.ts) on the console's court clock: `at` = its time on
 *  its camera's recording clock + that camera's Align offset. A point's `start` is where its replay begins:
 *  LEAD_MS before the call that decided it (a tapped point: before its last call, else 6 s before the tap). */
export type CourtCall = MarkCall & { at: number; sideName: string; run?: string };
/** `run`: the court PC's game the point belongs to (its point page is /court/#/game/<run>/point/<n>). */
export type CourtPoint = MarkPoint & { at: number; start: number; contact: number | null; sideName: string; run: string };

export const LEAD_MS = 4000;
/** "Previous" restarts the point on screen once it is this far in (a media player's previous). The point's start is LEAD_MS before the ball that
 *  decided it, so with 1.5 s the arrow gave the same point again and again; only two very quick presses came to the one before (2026-12-26). */
const RESTART_MS = 8000;
/** The verdict shows from just before a contact until this long after it. */
const VERDICT_BEFORE_MS = 600;
const VERDICT_AFTER_MS = 2500;
/** "Contact" finds a call this close to the moment on screen. */
const CONTACT_NEAR_MS = 6000;

const KIND: Record<MarkCall["kind"], Key> = { in: "ps.kind.in", wall: "ps.kind.wall", double: "ps.kind.double" };

/** The court profile's stored end names ("n" / "s", the same on every language's page) as words. */
const ENDS: Record<string, Key> = { n: "ps.north", s: "ps.south", north: "ps.north", south: "ps.south" };

/** The glass a call was at, called as its camera is ("Left glass", lib/glass.ts); where nobody has said which side is left: the side's
 *  name as the court PC gave it (data), else "side 1" in the visitor's language. */
export function sideLabel({ sides, left }: Pick<CourtMarks, "sides" | "left">, side: number | null, t: TFn): string {
  if (side === null) return "";
  if (left) return t(side === left ? "ps.glassLeft" : "ps.glassRight");
  const n = (sides[String(side)] ?? "").trim();
  if (!n) return t("ps.side", { n: side });
  const end = ENDS[n.toLowerCase()];
  if (end) return t(end);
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

export function verdictText(c: CourtCall, labelOf: (path: string) => string, t: TFn): { head: string; how: string } {
  const how =
    c.how === "agree" ? t("ps.agree") : c.how === "disagree" && c.by ? t("ps.decided", { cam: labelOf(c.by) }) : t("ps.oneCam");
  return {
    // (the console cuts the call word and its " · " off the front: keep that shape)
    head: `${c.call} · ${t(KIND[c.kind])}${c.sideName ? ` · ${c.sideName}` : ""}`,
    how: c.corrected ? t("ps.fixed", { how }) : how,
  };
}

export function pointText(p: CourtPoint, t: TFn): string {
  const how = p.why === "tap" ? t("ps.tapped") : `OUT ${p.kind === "double" ? t("ps.kind.double") : t("ps.kind.wall")}${p.sideName ? ` ${p.sideName}` : ""}`;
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
  docked = false,
  hideShort = false,
}: {
  points: CourtPoint[];
  calls: CourtCall[];
  wall: number | null;
  ready: boolean;
  labelOf: (path: string) => string;
  onGo: (p: CourtPoint) => void;
  onContact: (c: CourtCall) => void;
  /** Paused on a contact: the point chip carries the verdict, large -- it is off the video there (UX C044). */
  docked?: boolean;
  /** A phone on its side, or a small one upright (under 640 px tall), has room for one strip: hidden there while
   *  the incident strip shows. */
  hideShort?: boolean;
}) {
  const t = useT();
  const { screen } = useSiteMode();
  const site = useCourtSite();
  const i = pointAt(points, wall);
  const cur = i >= 0 ? points[i] : null;
  const prev = prevPoint(points, wall);
  const next = nextPoint(points, wall);
  const verdict = verdictAt(calls, wall);
  const contact = contactFor(calls, cur, wall);
  const v = verdict ? verdictText(verdict, labelOf, t) : null;
  return (
    <div
      className={`controls-row no-scrollbar flex items-center gap-1 text-sm overflow-x-auto ${hideShort ? "short:!hidden [@media(max-height:640px)]:!hidden" : ""}`}
      role="group"
      aria-label={t("ps.group")}
    >
      <span className="pill pill-quiet !py-1 max-[399px]:!hidden" title={t("ps.onScreenTip")}>
        <Trophy className="h-3 w-3" aria-hidden />
        <span className="tabular-nums">
          {i >= 0 ? i + 1 : "–"}/{points.length}
        </span>
      </span>
      <button
        className="!min-h-9 !min-w-9 !px-1.5"
        onClick={() => prev && onGo(prev)}
        disabled={!ready || !prev}
        aria-label={t("ps.prev")}
        title={t("ps.prevTip")}
      >
        <ChevronsLeft className="icon" aria-hidden />
      </button>
      <button
        className={`!min-h-9 !px-2 inline-flex items-center gap-1.5 min-w-0 max-w-[60vw] sm:max-w-none ${docked && verdict ? (verdict.call === "IN" ? "verdict-docked is-in" : "verdict-docked is-out") : ""}`}
        onClick={() => cur && onGo(cur)}
        disabled={!ready || !cur}
        title={cur ? t("ps.replayTip", { n: cur.n, s: LEAD_MS / 1000 }) : undefined}
        aria-label={cur ? t("ps.pointAria", { n: cur.n, team: teamName(cur.team_name, cur.team, t), how: pointText(cur, t), score: cur.score }) : t("ps.none")}
      >
        {v && verdict ? (
          <>
            {docked && <span className="verdict-label max-md:!hidden whitespace-nowrap">{t("rc.verdict")}</span>}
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
              {/* a phone: "Blue" / "Red" for a team nobody named, so the score stays in sight */}
              <span className="max-[479px]:hidden">{teamName(cur.team_name, cur.team, t)}</span>
              <span className="min-[480px]:hidden">{teamName(cur.team_name, cur.team, t, true)}</span>{" "}
              <span className="muted max-[479px]:!hidden">· {pointText(cur, t)} ·</span>{" "}
              <span className="font-semibold tabular-nums">{pointScore(cur, t)}</span>
            </span>
          </>
        ) : (
          <span className="muted">{t("ps.before")}</span>
        )}
      </button>
      <button
        className="!min-h-9 !min-w-9 !px-1.5"
        onClick={() => next && onGo(next)}
        disabled={!ready || !next}
        aria-label={t("ps.next")}
        title={t("ps.nextTip")}
      >
        <ChevronsRight className="icon" aria-hidden />
      </button>
      <span className="flex-1" />
      {cur && !screen && (
        // the point on screen in 3D, on the court part of the site (one website, 2026-12-09): the night analysis'
        // 3D, or the 3D of its call made there and then. A new tab, so this replay keeps its place. (Not on the
        // court's own touch screen, which has one page and no tabs to come back from: the console's 3D is there.)
        <a
          className="btn !min-h-9 !min-w-9 !px-2 inline-flex items-center gap-1"
          href={`${site}/#/game/${encodeURIComponent(cur.run)}/point/${cur.n}`}
          target="_blank"
          rel="noopener"
          aria-label={t("ps.in3dAria", { n: cur.n })}
          title={t("ps.in3dTip", { n: cur.n })}
        >
          <Box className="icon" aria-hidden />
          <span>3D</span>
          {/* it opens a new tab: the site's mark for that */}
          <ExternalLink className="h-3.5 w-3.5 opacity-70 max-[479px]:!hidden" aria-hidden />
        </a>
      )}
      <button
        className="!min-h-9 !min-w-9 !px-2 inline-flex items-center gap-1"
        onClick={() => contact && onContact(contact)}
        disabled={!ready || !contact}
        aria-label={t("ps.contactAria")}
        title={t("ps.contactTip")}
      >
        <Crosshair className="icon" aria-hidden />
        <span className="hidden sm:inline">{t("ps.contact")}</span>
      </button>
    </div>
  );
}
