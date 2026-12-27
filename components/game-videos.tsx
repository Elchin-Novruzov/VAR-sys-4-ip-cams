"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from "react";
import { Download, Film, Play } from "lucide-react";
import { allPoints, lengthOf, PART_MAX_MS, PART_MIN_MS, pointSpans, type GamePoint, type GameVideos, type Span } from "@/lib/game-moments";
import { useLang, useT } from "@/lib/i18n/client";
import { fmtDay } from "@/lib/i18n/day";
import { camLabel } from "@/lib/i18n/translate";
import { byClubClock, fmtDateTime, fmtDuration } from "@/lib/time";
import { ShareVideo, sizeOf, useIphone } from "./share-video";
import "./game-videos.css";

/**
 * The videos of a game (lib/games.ts), on the phone that scanned the game's code: every point as a short video (lib/game-moments.ts:
 * how long), all of them in one, or any part "from there to there". A video is made while it is sent, so nothing here
 * waits for anything to be ready.
 */
export function GameVideosPage({ game, club }: { game: GameVideos; club: boolean }) {
  const t = useT();
  const lang = useLang();
  const [camera, setCamera] = useState(game.cameras[0].path);
  const [tab, setTab] = useState<"points" | "part">(game.points.length ? "points" : "part");
  const cam = game.cameras.find((c) => c.path === camera) ?? game.cameras[0];
  const iphone = useIphone();
  const clock = (ms: number) => fmtDateTime(byClubClock(ms, club));
  const team = (x: "A" | "B") => game.names[x] || t(x === "A" ? "gm.teamA" : "gm.teamB");

  return (
    <div className="gv flex-1">
      <section className="gv-top">
        <h1 className="gv-title display">{t("gm.title")}</h1>
        <p className="gv-when">
          {game.court} · {fmtDay(byClubClock(game.start, club), lang)}, {clock(game.start).slice(11, 16)}–{clock(game.end).slice(11, 16)}
        </p>
        {game.sets.length > 0 && (
          <dl className="gv-score">
            {(["A", "B"] as const).map((x, i) => (
              <div key={x} className={`gv-side is-${x.toLowerCase()}`}>
                <dt>{team(x)}</dt>
                <dd className="display">
                  {game.sets.map((s, k) => (
                    <span key={k} className={s[i] > s[1 - i] ? "" : "is-less"}>
                      {s[i]}
                    </span>
                  ))}
                </dd>
              </div>
            ))}
          </dl>
        )}
        <p className="gv-until">{t("gm.until", { day: fmtDay(byClubClock(game.until, club), lang) })}</p>
      </section>

      {game.points.length > 0 && (
        <div className="gv-tabs" role="group">
          {(["points", "part"] as const).map((x) => (
            <button key={x} type="button" className="seg" aria-pressed={tab === x} onClick={() => setTab(x)}>
              {t(x === "points" ? "gm.points" : "gm.part")}
              {x === "points" && <span className="gv-count">{game.points.length}</span>}
            </button>
          ))}
        </div>
      )}
      {game.cameras.length > 1 && (
        <div className="gv-cams" role="group" aria-label={t("gm.camera")}>
          <span className="muted">{t("gm.camera")}</span>
          {game.cameras.map((c) => (
            <button key={c.path} type="button" className="seg" aria-pressed={c === cam} onClick={() => setCamera(c.path)}>
              {camLabel(lang, c.label)}
            </button>
          ))}
        </div>
      )}
      {iphone && <p className="gv-hint">{t("gm.photos")}</p>}
      {tab === "points" ? <Points game={game} cam={cam} team={team} clock={clock} /> : <Part key={cam.path} game={game} cam={cam} clock={clock} />}
    </div>
  );
}

type Cam = GameVideos["cameras"][number];
const base = (game: GameVideos) => `/api/games/${game.token}`;
const partUrl = (game: GameVideos, cam: Cam, [a, b]: Span) => `${base(game)}/video?camera=${encodeURIComponent(cam.path)}&from=${Math.round(a)}&to=${Math.round(b)}`;
/** (one picture every two seconds: the same address for the moments between, and the browser has it already) */
const stillUrl = (game: GameVideos, cam: Cam, at: number) => `${base(game)}/still?camera=${encodeURIComponent(cam.path)}&at=${Math.round(at / 2000) * 2000}`;

// ---------------------------------------------------------------- the points

function Points({ game, cam, team, clock }: { game: GameVideos; cam: Cam; team: (x: "A" | "B") => string; clock: (ms: number) => string }) {
  const t = useT();
  const [open, setOpen] = useState<number | null>(null);
  const groups = useMemo(() => {
    const out: { set: number; game: number; points: { p: GamePoint; i: number }[] }[] = [];
    game.points.forEach((p, i) => {
      const last = out[out.length - 1];
      if (last && last.set === p.set && last.game === p.game) last.points.push({ p, i });
      else out.push({ set: p.set, game: p.game, points: [{ p, i }] });
    });
    return out;
  }, [game.points]);
  const spans = useMemo(() => pointSpans(game.points, game.start), [game.points, game.start]);
  const all = useMemo(() => lengthOf(allPoints(game.points, game.start)), [game.points, game.start]);
  const ended = { game: "gm.wonGame", set: "gm.wonSet", match: "gm.wonMatch" } as const;

  return (
    <>
      <section className="gv-all card">
        <Film className="gv-all-i" aria-hidden />
        <div>
          <h2>{t("gm.all")}</h2>
          <p className="muted">{t("gm.size", { time: fmtDuration(all / 1000), size: sizeOf((all / 1000) * cam.rate, t) })}</p>
        </div>
        <a className="btn btn-accent" href={`${base(game)}/video?camera=${encodeURIComponent(cam.path)}&points=all&download=1`} download>
          <Download className="icon" aria-hidden />
          {t("gm.download")}
        </a>
      </section>
      <p className="gv-hint">{t("gm.each")}</p>
      {groups.map((g) => (
        <section key={g.points[0].i} className="gv-group">
          <h2 className="gv-group-h">
            {t("gm.set", { n: g.set })} <span>{t("gm.game", { n: g.game })}</span>
          </h2>
          <ul>
            {g.points.map(({ p, i }) => (
              <li key={i} className={`gv-point is-${p.team.toLowerCase()}${open === i ? " is-open" : ""}`}>
                {open === i && <Film20 game={game} cam={cam} span={spans[i]} at={sightOf(p, spans[i])} />}
                <button type="button" className="gv-row" aria-expanded={open === i} aria-label={t("gm.watchPoint", { score: p.score })} onClick={() => setOpen(open === i ? null : i)}>
                  {open !== i && (
                    <span className="gv-still">
                      {/* eslint-disable-next-line @next/next/no-img-element -- made on the spot by our own route */}
                      <img src={stillUrl(game, cam, sightOf(p, spans[i]))} alt="" loading="lazy" />
                      <Play aria-hidden />
                    </span>
                  )}
                  <span className="gv-what">
                    <b className="display">{p.score}</b>
                    <span className="gv-who">{p.ended ? t(ended[p.ended], { team: team(p.team) }) : team(p.team)}</span>
                    <time>{clock(p.t).slice(11)}</time>
                  </span>
                </button>
                {open === i ? (
                  <ShareVideo url={partUrl(game, cam, spans[i])} bytes={(lengthOf([spans[i]]) / 1000) * cam.rate} />
                ) : (
                  <a className="gv-get" href={`${partUrl(game, cam, spans[i])}&download=1`} download aria-label={`${t("gm.download")}, ${p.score}`}>
                    <Download aria-hidden />
                  </a>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

/** The picture that stands for a point: play, just before its end (a touch comes some ten seconds after that). */
const sightOf = (p: GamePoint, [from]: Span) => (p.tap ? Math.max(from + 1000, p.t - 12_000) : p.t - 2000);

/** A part's video, playing, in the middle of the screen: opened by a touch low on a phone it played below the edge. */
function Film20({ game, cam, span, at }: { game: GameVideos; cam: Cam; span: Span; at: number }) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // (the whole card: the buttons under the video too)
    (el.closest(".gv-point") ?? el).scrollIntoView({ block: "center", behavior: calm ? "auto" : "smooth" });
  }, []);
  const [cannot, setCannot] = useState(false);
  const src = partUrl(game, cam, span);
  return (
    <div className="gv-film" ref={box}>
      <video key={src} src={src} poster={stillUrl(game, cam, at)} controls autoPlay muted playsInline preload="auto" onError={() => setCannot(true)} onPlaying={() => setCannot(false)} />
      {cannot && <p className="gv-cannot">{t("gm.cannot")}</p>}
    </div>
  );
}

// ---------------------------------------------------------------- "from there to there"

const clamp = (x: number, a: number, b: number) => Math.min(Math.max(x, a), Math.max(a, b));
/** The lower line shows this much of the game at least. */
const NEAR_MS = 150_000;
const STEPS = [-10, -1, 1, 10];

function Part({ game, cam, clock }: { game: GameVideos; cam: Cam; clock: (ms: number) => string }) {
  const t = useT();
  const first = pointSpans(game.points, game.start).at(-1)?.[0] ?? game.start;
  const [span, setSpan] = useState<Span>(() => [first, Math.min(game.end, first + 60_000)]);
  const [near, setNear] = useState<Span>(() => nearOf([first, first + 60_000], game));
  const [watch, setWatch] = useState<Span | null>(null);
  const change = useCallback((next: Span) => {
    setSpan(next);
    setWatch(null);
  }, []);
  // one end moves; the other one gives way where the part would be too short, or longer than a video may be
  const move = useCallback(
    (end: 0 | 1, to: number) => {
      const x = clamp(to, game.start + (end ? PART_MIN_MS : 0), game.end - (end ? 0 : PART_MIN_MS));
      change(end ? [clamp(span[0], x - PART_MAX_MS, x - PART_MIN_MS), x] : [x, clamp(span[1], x + PART_MIN_MS, x + PART_MAX_MS)]);
    },
    [span, game.start, game.end, change],
  );
  const settle = useCallback((s: Span) => setNear(nearOf(s, game)), [game]);
  const goTo = (at: number) => {
    const len = span[1] - span[0];
    const a = clamp(at - len / 2, game.start, game.end - len);
    change([a, a + len]);
    settle([a, a + len]);
  };
  const len = span[1] - span[0];
  return (
    <section className="gv-part">
      {!game.points.length && <p className="gv-hint">{t("gm.noScore")}</p>}
      <p className="gv-hint">{t("gm.how")}</p>
      <div className="gv-line-h">
        <span>{t("gm.whole")}</span>
        <span className="muted">{fmtDuration((game.end - game.start) / 1000)}</span>
      </div>
      <Line game={game} view={[game.start, game.end]} span={span} onAt={goTo} clock={clock} small />
      <Line game={game} view={near} span={span} onEnd={move} onDone={() => settle(span)} onAt={goTo} clock={clock} />
      <div className="gv-ends">
        {([0, 1] as const).map((end) => (
          <div key={end} className="gv-end">
            <Still game={game} cam={cam} at={span[end]} />
            <div className="gv-end-h">
              <b>{t(end ? "gm.end" : "gm.start")}</b>
              <time>{clock(span[end]).slice(11)}</time>
            </div>
            <div className="gv-steps">
              {STEPS.map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-label={`${t(end ? "gm.end" : "gm.start")}: ${t("gm.sec", { n: `${n > 0 ? "+" : "−"}${Math.abs(n)}` })}`}
                  onClick={() => {
                    move(end, span[end] + n * 1000);
                    if (span[end] + n * 1000 < near[0] || span[end] + n * 1000 > near[1]) settle([span[0] + (end ? 0 : n * 1000), span[1] + (end ? n * 1000 : 0)]);
                  }}
                >
                  {n > 0 ? "+" : "−"}
                  {Math.abs(n)}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
      {watch && <Film20 game={game} cam={cam} span={watch} at={watch[0]} />}
      <p className="gv-len">
        <b className="display">{fmtDuration(len / 1000)}</b>
        <span className="muted">{len >= PART_MAX_MS - 500 ? t("gm.max") : t("gm.about", { size: sizeOf((len / 1000) * cam.rate, t) })}</span>
      </p>
      {!watch && (
        <button type="button" className="btn gv-watch" onClick={() => setWatch(span)}>
          <Play className="icon" aria-hidden />
          {t("gm.watch")}
        </button>
      )}
      <ShareVideo key={`${span[0]}-${span[1]}`} url={partUrl(game, cam, span)} bytes={(len / 1000) * cam.rate} main />
    </section>
  );
}

/** What the lower line shows around a part. */
function nearOf([a, b]: Span, game: GameVideos): Span {
  const wide = Math.min(game.end - game.start, Math.max(NEAR_MS, (b - a) * 1.6));
  const from = clamp((a + b) / 2 - wide / 2, game.start, game.end - wide);
  return [from, from + wide];
}

/** The width a score needs over the line. */
const SCORE_PX = 44;
function useWidth(box: RefObject<HTMLElement | null>, on: boolean): number {
  const [w, setW] = useState(320);
  useEffect(() => {
    if (!on || !box.current) return;
    const watch = new ResizeObserver(([e]) => setW(e.contentRect.width));
    watch.observe(box.current);
    return () => watch.disconnect();
  }, [box, on]);
  return w;
}

/** A stretch of the game as a line: the points on it, the chosen part, and (below) its two ends to pull. */
function Line({
  game,
  view: [from, to],
  span,
  onAt,
  onEnd,
  onDone,
  clock,
  small = false,
}: {
  game: GameVideos;
  view: Span;
  span: Span;
  onAt: (at: number) => void;
  onEnd?: (end: 0 | 1, at: number) => void;
  onDone?: () => void;
  clock: (ms: number) => string;
  small?: boolean;
}) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  const pull = useRef<{ end: 0 | 1; off: number } | null>(null);
  const pct = (at: number) => `${(100 * (at - from)) / (to - from)}%`;
  const atOf = (e: PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    return from + ((e.clientX - r.left) / r.width) * (to - from);
  };
  const seen = game.points.filter((p) => p.t >= from && p.t <= to);
  // a score stands over its stroke only where the one before it leaves the room
  const wide = useWidth(box, !small);
  const said = new Set<GamePoint>();
  for (const p of seen) {
    const last = [...said].at(-1);
    if (!last || ((p.t - last.t) / (to - from)) * wide >= SCORE_PX) said.add(p);
  }
  const down = (e: PointerEvent) => {
    if (e.button) return;
    const end = (e.target as HTMLElement).closest<HTMLElement>("[data-end]")?.dataset.end;
    e.preventDefault();
    if (end === undefined || !onEnd) {
      onAt(atOf(e));
      if (small) pull.current = { end: 0, off: 0 };
    } else pull.current = { end: end === "1" ? 1 : 0, off: span[end === "1" ? 1 : 0] - atOf(e) };
    if (pull.current) box.current!.setPointerCapture(e.pointerId);
  };
  const moved = (e: PointerEvent) => {
    if (!pull.current) return;
    if (small) onAt(atOf(e));
    else onEnd!(pull.current.end, atOf(e) + pull.current.off);
  };
  const up = () => {
    if (!pull.current) return;
    pull.current = null;
    onDone?.();
  };
  const key = (e: KeyboardEvent, end: 0 | 1) => {
    const step = { ArrowLeft: -1000, ArrowDown: -1000, ArrowRight: 1000, ArrowUp: 1000, PageDown: -10_000, PageUp: 10_000 }[e.key];
    if (!step) return;
    e.preventDefault();
    onEnd!(end, span[end] + step);
  };
  return (
    <div className={`gv-line${small ? " is-small" : ""}`} ref={box} onPointerDown={down} onPointerMove={moved} onPointerUp={up} onPointerCancel={up}>
      <div className="gv-rail" />
      {seen.map((p, i) => (
        <i key={i} className={`gv-tick is-${p.team.toLowerCase()}${p.ended ? " is-end" : ""}`} style={{ left: pct(p.t) }}>
          {!small && said.has(p) && <em>{p.score}</em>}
        </i>
      ))}
      <div className="gv-chosen" style={{ left: pct(Math.max(from, span[0])), right: `calc(100% - ${pct(Math.min(to, span[1]))})` }} />
      {onEnd &&
        ([0, 1] as const).map((end) => (
          <button
            key={end}
            type="button"
            role="slider"
            data-end={end}
            className={`gv-pull is-${end ? "end" : "start"}`}
            style={{ left: pct(span[end]) }}
            aria-label={t(end ? "gm.end" : "gm.start")}
            aria-valuemin={Math.round(game.start / 1000)}
            aria-valuemax={Math.round(game.end / 1000)}
            aria-valuenow={Math.round(span[end] / 1000)}
            aria-valuetext={clock(span[end]).slice(11)}
            onKeyDown={(e) => key(e, end)}
            onKeyUp={onDone}
          />
        ))}
    </div>
  );
}

/** The picture at a moment. While an end is pulled the one before stays, and only where it rests a new one is asked for. */
function Still({ game, cam, at }: { game: GameVideos; cam: Cam; at: number }) {
  const want = stillUrl(game, cam, at);
  const [src, setSrc] = useState(want);
  useEffect(() => {
    if (want === src) return;
    const id = setTimeout(() => setSrc(want), 220);
    return () => clearTimeout(id);
  }, [want, src]);
  return (
    <span className="gv-still">
      {/* eslint-disable-next-line @next/next/no-img-element -- made on the spot by our own route */}
      <img src={src} alt="" />
    </span>
  );
}
