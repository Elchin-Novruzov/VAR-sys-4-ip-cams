"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import type { SerializedClip } from "@/lib/types";
import { covers, EVERYTHING, filmTime, momentOf } from "@/lib/clip-clock";
import { ClipMissing } from "./clip-missing";
import { byClubClock, fmtBytes, fmtDateTime, fmtDuration } from "@/lib/time";
import { Check, Download, Link2, Pause, Play, RotateCcw, Share2, Smartphone } from "lucide-react";
import { copyText } from "@/lib/copy-text";
import { useLang, useT } from "@/lib/i18n/client";
import { fmtDay } from "@/lib/i18n/day";
import { translateKnown } from "@/lib/i18n/translate";
import { afterTap, theEnds } from "@/lib/chosen-cameras";
import { refusesFile } from "@/lib/video-format";
import { StandStill } from "@/lib/stand-still";
import { useCamName, useSiteMode } from "./site-mode";
import { QrSheet, type ClipShare } from "./qr-sheet";
import { ShareVideo } from "./share-video";
import { SlowLine } from "./slow-line";
import { CannotShow } from "./cannot-show";
import { ZoomPan } from "./zoom-pan";

/** Plays a saved clip, all cameras together, with the same slow-motion and
 *  zoom as the live console. Used by the private clip page and the public
 *  share page; only the file URL base differs. A plain string prop, not a
 *  function: server components cannot pass functions to a client component.
 *  `share`: on a court's own screen its link and the code for it (lib/share-link.ts): nothing is downloaded or copied there.
 *  `children`: what else can be done with it, after the downloads (Delete, components/delete-clip.tsx). */
export function ClipPlayers({
  clip,
  fileBase,
  showShare = false,
  share = null,
  children,
}: {
  clip: SerializedClip;
  fileBase: string;
  showShare?: boolean;
  share?: ClipShare | null;
  children?: ReactNode;
}) {
  const t = useT();
  const lang = useLang();
  const camName = useCamName();
  const units = { kb: t("u.kb"), mb: t("u.mb") };
  const fileUrl = (camera: string) => `${fileBase}?camera=${encodeURIComponent(camera)}`;
  // (a download that broke off goes on where it was: that answer is the whole rest, not a piece, lib/http.ts)
  const downloadUrl = (camera: string) => `${fileUrl(camera)}&download=1`;
  const refs = useRef<Record<string, HTMLVideoElement | null>>({});
  const [rate, setRate] = useState(1);
  const [copied, setCopied] = useState(false);
  // The page origin is browser-only; on the server it renders empty and the
  // client fills it in without a setState-in-effect.
  const here = useSyncExternalStore(
    () => () => {},
    () => window.location.origin,
    () => "",
  );
  const sends = useSyncExternalStore(
    () => () => {},
    () => typeof navigator.share === "function",
    () => false,
  );
  const [code, setCode] = useState(false);
  // (the site's own address for links, when it has one: PUBLIC_URL, lib/share-link.ts)
  const { club, shareBase, wifiOnly, outside, screen } = useSiteMode();
  const origin = shareBase ?? here;
  // a court's own computer saves four to ten cameras: more of them beside each other, and the buttons that play them
  // all stay in sight at the page's lower edge (they stood below the last picture)
  const many = club && clip.cameras.length > 2;
  // Outside the club two of them at a time, the others when they are asked for: every picture goes out through the
  // club's own internet line (lib/entrance.ts). A clip of two has the row too: one of them may be enough for the line.
  const few = !!outside && clip.cameras.length > 1;
  const [angles, setAngles] = useState(() => theEnds(clip.cameras).map((c) => c.path));
  const opened = useRef<string[]>([]);
  // the pictures stand still for want of data: said over them, with what helps (as on the replay and the live page)
  const [slow, setSlow] = useState(false);
  // the cameras whose format this browser cannot show
  const [refused, setRefused] = useState<string[]>([]);
  const ask = useCallback((path: string, v: HTMLVideoElement) => {
    void refusesFile(v).then((no) => no && setRefused((r) => (r.includes(path) ? r : [...r, path])));
  }, []);
  // (a file can be there, or be refused, before this page's code is awake: nobody heard its event then)
  useEffect(() => {
    for (const [path, v] of Object.entries(refs.current)) if (v) ask(path, v);
  }, [ask]);
  const still = useRef(new StandStill());
  const shown = few ? angles.flatMap((p) => clip.cameras.filter((c) => c.path === p)) : clip.cameras;
  const tapAngle = (path: string) => {
    const next = afterTap(angles, path, opened.current);
    for (const gone of angles.filter((p) => !next.includes(p))) {
      // its download ends now, not when the browser gets round to a picture that is off the page
      const v = refs.current[gone];
      v?.pause();
      v?.removeAttribute("src");
      v?.load();
    }
    opened.current = [...opened.current.filter((p) => next.includes(p) && p !== path), ...(next.includes(path) ? [path] : [])];
    still.current.again();
    setAngles(next);
  };
  useEffect(() => {
    if (!outside) return;
    const look = () => {
      // (a browser that saves data loads nothing until Play: that picture does not wait)
      const waits = (v: HTMLVideoElement | null) => !!v && !v.ended && v.networkState === v.NETWORK_LOADING && v.readyState < (v.paused ? v.HAVE_CURRENT_DATA : v.HAVE_FUTURE_DATA);
      const films = Object.values(refs.current);
      const asked = films.some((v) => v?.seeking) ? 0 : null; // (somebody went to another moment of it)
      if (still.current.look(!document.hidden && films.some(waits), performance.now(), asked)) setSlow(still.current.slow);
    };
    const id = setInterval(look, 500);
    return () => clearInterval(id);
  }, [outside]);
  // What one camera did not record is not in its film (lib/clip-clock.ts), so its seconds are not the other film's. Played
  // together, a camera stands still where it has no picture, with the words for that over it, until the others are there.
  const [dark, setDark] = useState<string[]>([]);
  const together = useRef(false);
  const waiting = useRef(new Set<HTMLVideoElement>());
  const uneven = clip.cameras.some((c) => c.has);
  useEffect(() => {
    if (!uneven) return;
    const look = () => {
      const films = clip.cameras.flatMap(({ path, has = EVERYTHING }) => {
        const v = refs.current[path];
        // (one that waited and was started by hand does not wait any more)
        if (v && !v.paused) waiting.current.delete(v);
        return v && v.readyState > 0 ? [{ path, has, v, at: momentOf(has, v.currentTime) }] : [];
      });
      // The clip is where its rearmost picture is: of the ones that play, else of the ones somebody stopped, and when all
      // others have come to their end, of the ones that wait.
      const free = films.filter(({ v }) => !v.ended && !waiting.current.has(v));
      const going = free.filter(({ v }) => !v.paused);
      const some = [going, free, films.filter(({ v }) => !v.ended)].find((s) => s.length);
      const now = some ? Math.min(...some.map((f) => f.at)) : Math.max(...films.map((f) => f.at));
      const none: string[] = [];
      for (const { path, has, v } of films) {
        if (covers(has, now)) {
          if ((free.length && !going.length) || !waiting.current.delete(v)) continue;
          if (Math.abs(v.currentTime - filmTime(has, now)) > 0.15) v.currentTime = filmTime(has, now);
          v.play().catch(() => {});
        } else if (v.paused || v.ended || together.current) {
          // (no word about a second: the club's recorder puts its clock right by one now and then, and no picture is missing)
          if (!covers(has, now, 0.6)) none.push(path);
          if (v.paused || v.ended) continue;
          waiting.current.add(v);
          v.pause();
        }
      }
      setDark((before) => (before.join() === none.join() ? before : none));
    };
    const id = setInterval(look, 100);
    return () => clearInterval(id);
  }, [uneven, clip.cameras]);

  const all = () => clip.cameras.flatMap(({ path, has = EVERYTHING }) => (refs.current[path] ? [{ path, has, v: refs.current[path] }] : []));
  /** An angle that was opened later comes in at the other one's moment and speed: first there (`ready` false: its length
   *  is known), then, with its first pictures, playing if the other one plays. */
  const joined = useRef(new WeakSet<HTMLVideoElement>());
  const join = (v: HTMLVideoElement, ready: boolean) => {
    if (joined.current.has(v)) return;
    if (ready) joined.current.add(v);
    const [me, other] = [all().find((o) => o.v === v), all().find((o) => o.v !== v && o.v.readyState > 0)];
    if (!me || !other) return;
    const at = filmTime(me.has, momentOf(other.has, other.v.currentTime));
    v.playbackRate = rate;
    if (Math.abs(v.currentTime - at) > 0.1) v.currentTime = at;
    if (ready && (!other.v.paused || waiting.current.has(other.v))) v.play().catch(() => {});
  };

  const playAll = () => {
    const films = all();
    const m = films.find((f) => !dark.includes(f.path)) ?? films[0];
    if (!m) return;
    const now = momentOf(m.has, m.v.currentTime);
    together.current = true;
    waiting.current.clear();
    for (const { has, v } of films) {
      v.currentTime = filmTime(has, now);
      v.playbackRate = rate;
      if (!covers(has, now)) waiting.current.add(v);
      // (not allowed, or its picture was taken off the page before it could)
      else v.play().catch(() => {});
    }
  };
  const pauseAll = () => {
    together.current = false;
    waiting.current.clear();
    all().forEach(({ v }) => v.pause());
  };
  const restart = () => {
    pauseAll();
    all().forEach(({ v }) => (v.currentTime = 0));
  };
  const changeRate = (r: number) => {
    setRate(r);
    all().forEach(({ v }) => (v.playbackRate = r));
  };

  const until = new Date(clip.shareUntil).getTime();
  // read once, when the page opens: a clock read during render is not allowed, and a link ends on a day, not a second
  const [ended] = useState(() => until <= Date.now());
  const shareUrl = `${origin}/share/${clip.shareToken}`;
  const copy = async () => {
    if (!(await copyText(shareUrl))) return void window.prompt(t("clip.copyPrompt"), shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  const start = byClubClock(new Date(clip.start).getTime(), club);

  return (
    <div className="p-2 sm:p-4 space-y-3 max-w-7xl mx-auto fade">
      <div className="px-1 space-y-0.5">
        {clip.label.trim().toLowerCase() !== "saved moment" && <div className="eyebrow">{t("clip.default")}</div>}
        <h1 className="display text-3xl sm:text-4xl break-words">{translateKnown(lang, clip.label)}</h1>
        {/* local time differs between the server and the viewer's browser */}
        <p className="text-sm muted" suppressHydrationWarning>
          {fmtDay(start, lang)}, {fmtDateTime(start).slice(11)} · {fmtDuration(clip.durationSec)} · <span className="inline-block">{clip.court ?? clip.courtSlug}</span>
          {clip.goesAt && (
            <>
              {" · "}
              <span className="whitespace-nowrap" suppressHydrationWarning>
                {t("clip.goes", { date: fmtDay(new Date(clip.goesAt).getTime(), lang) })}
              </span>
            </>
          )}
        </p>
        <ClipMissing clip={clip} className="text-sm pt-1" />
      </div>
      {few && (
        <div className="clip-angles" role="group" aria-label={t("rc.chooseCamera")}>
          <div>
            {clip.cameras.map((cam) => (
              <button key={cam.path} type="button" className="seg" aria-pressed={angles.includes(cam.path)} onClick={() => tapAngle(cam.path)}>
                {camName(cam.label.replace(/^Detector\s*·\s*/, ""))}
              </button>
            ))}
          </div>
          {slow ? <SlowLine className="in-page" onKeep={shown.length > 1 ? () => tapAngle(shown[1].path) : null} /> : <p>{t("out.why")}</p>}
        </div>
      )}
      <div className={`relative grid gap-2 grid-cols-1${shown.length === 1 ? " clip-one" : " landscape:grid-cols-2"}${many && !few ? " sm:grid-cols-2" : ""}${many && !few && clip.cameras.length > 4 ? " landscape:lg:grid-cols-3!" : ""}`}>
        {shown.some((c) => refused.includes(c.path)) && <CannotShow all={shown.length <= 2 && shown.every((c) => refused.includes(c.path))} />}
        {shown.map((cam) => (
          <div
            key={cam.path}
            className="relative aspect-video rounded-xl overflow-hidden"
            style={{ background: "#000", border: "1px solid var(--line)" }}
          >
            <ZoomPan className="w-full h-full" label={camName(cam.label)}>
              <video
                ref={(el) => {
                  refs.current[cam.path] = el;
                }}
                // (an iPhone loads nothing before Play and shows black: from a moment of its own it shows that one)
                src={`${fileUrl(cam.path)}#t=0.001`}
                muted
                playsInline
                disablePictureInPicture
                preload="auto"
                controls
                className="w-full h-full object-contain"
                onError={(e) => ask(cam.path, e.currentTarget)}
                onLoadedData={(e) => ask(cam.path, e.currentTarget)}
                onLoadedMetadata={few ? (e) => join(e.currentTarget, false) : undefined}
                onCanPlay={few ? (e) => join(e.currentTarget, true) : undefined}
              />
            </ZoomPan>
            {dark.includes(cam.path) && (
              <div className="absolute inset-0 grid place-items-center px-6 text-center text-sm pointer-events-none" style={{ background: "rgba(0,0,0,0.55)" }}>
                {t("rc.tile.gap")}
              </div>
            )}
            <div className="absolute left-2 top-2 tile-label pointer-events-none">
              {camName(cam.label)} · {fmtBytes(cam.bytes, units)}
            </div>
          </div>
        ))}
      </div>
      {slow && !few && <SlowLine className="in-page" onKeep={null} />}
      <div className={many ? "clip-deck" : "flex flex-wrap items-center gap-2"}>
        <button onClick={restart} className="inline-flex items-center gap-1.5">
          <RotateCcw className="icon" aria-hidden />
          {many ? <span className="max-sm:sr-only">{t("clip.start")}</span> : t("clip.start")}
        </button>
        <button
          onClick={playAll}
          className="font-semibold inline-flex items-center gap-1.5"
          style={{ background: "var(--text)", color: "var(--bg)", borderColor: "transparent" }}
        >
          <Play className="icon" aria-hidden fill="currentColor" />
          {shown.length === 2 ? t("clip.playBoth") : t("c.play")}
        </button>
        <button onClick={pauseAll} className="inline-flex items-center gap-1.5">
          <Pause className="icon" aria-hidden fill="currentColor" />
          {many ? <span className="max-sm:sr-only">{t("c.pause")}</span> : t("c.pause")}
        </button>
        <div className="flex gap-1">
          {[1, 0.5, 0.25, 0.1].map((s) => (
            <button key={s} onClick={() => changeRate(s)} className="seg text-sm" aria-pressed={rate === s}>
              {s}×
            </button>
          ))}
        </div>
        {/* (a clip of one camera has its video to share, below) */}
        {showShare && !ended && !screen && sends && clip.cameras.length > 1 && (
          <button onClick={() => void navigator.share({ url: shareUrl }).catch(() => {})} className="ml-auto whitespace-nowrap inline-flex items-center gap-1.5">
            <Share2 className="icon" aria-hidden />
            {t("gm.share")}
          </button>
        )}
        {showShare && !ended && !screen && (
          <button onClick={copy} className={`btn-brand whitespace-nowrap inline-flex items-center gap-1.5${sends && clip.cameras.length > 1 ? "" : " ml-auto"}`}>
            {copied ? <Check className="icon" aria-hidden /> : <Link2 className="icon" aria-hidden />}
            {copied ? t("clip.copied") : t("clip.copy")}
          </button>
        )}
      </div>
      {screen && share && !ended && (
        <button type="button" className="btn btn-accent clip-take" onClick={() => setCode(true)}>
          <Smartphone aria-hidden strokeWidth={2.2} />
          {t("ez.save")}
        </button>
      )}
      {code && share && <QrSheet share={share} until={clip.shareUntil} clip={clip} onDone={() => setCode(false)} />}
      {!screen && clip.cameras.length === 1 && <ShareVideo url={fileUrl(clip.cameras[0].path)} bytes={clip.cameras[0].bytes} main className="clip-acts" />}
      <div className={`flex flex-wrap items-center gap-2 text-sm${screen ? " hidden" : ""}`}>
        {clip.cameras.length > 1 && <span className="font-semibold">{t("clip.saveVideo")}</span>}
        {clip.cameras.length > 1 && clip.cameras.map((cam) => (
          <a key={cam.path} href={downloadUrl(cam.path)} download className="btn btn-ghost !min-h-9 !px-3 text-sm !font-medium">
            <Download className="icon" aria-hidden />
            {camName(cam.label)}
          </a>
        ))}
        {children && <span className="ml-auto inline-flex">{children}</span>}
      </div>
      {!showShare && !ended && (
        <p className="text-sm muted" suppressHydrationWarning>
          {t("clip.linkUntil", { date: fmtDay(until, lang) })}
        </p>
      )}
      {showShare && origin && !screen && (
        <p className="text-xs break-words muted">
          {ended ? t("clip.ended") : t("clip.anyone", { url: shareUrl, date: fmtDay(until, lang) })}
          {!ended && wifiOnly && ` ${t("clip.wifi")}`}
        </p>
      )}
    </div>
  );
}
