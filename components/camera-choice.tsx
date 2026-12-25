"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Cctv, Check, ChevronDown, VideoOff, X } from "lucide-react";
import type { CameraConfig } from "@/lib/types";
import { afterTap, camsCookie } from "@/lib/chosen-cameras";
import { useLang, useT } from "@/lib/i18n/client";
import type { Lang } from "@/lib/i18n/langs";
import { camLabel } from "@/lib/i18n/translate";

/**
 * Which cameras a visitor outside the club watches: one or two of the court's (2026-12-23, lib/chosen-cameras.ts),
 * on the replay page and on the live page. The server gives a page those two and nothing else; here is the way to
 * others: a button with "2 / 8", the names over the pictures, and the sheet with every camera's picture of the moment
 * on screen. In the club nothing of this is drawn.
 */

/** Remembered for this visitor (a cookie the server reads), and in the address: the server draws the page again with
 *  these cameras. It is the same page: the camera that stays plays on. */
function remember(court: string, paths: string[]): string {
  const cams = paths.join(",");
  try {
    document.cookie = `${camsCookie(court)}=${encodeURIComponent(cams)}; path=/; max-age=31536000; SameSite=Lax`;
  } catch {
    // for this visit only
  }
  const q = new URLSearchParams(window.location.search);
  q.delete("camera"); // (the one a link had opened alone)
  q.delete("cams");
  const rest = q.toString();
  // (a camera's path is letters, digits and dashes: the address stays one a person can read)
  return `${window.location.pathname}?${rest ? `${rest}&` : ""}cams=${cams}`;
}

/** A line camera without the word before its name, as on the live page: its picture shows what it is. */
const shortLabel = (lang: Lang, cam: CameraConfig) => camLabel(lang, cam.label.replace(/^Detector\s*·\s*/, ""));

export type CameraChoice = ReturnType<typeof useCameraChoice>;

/** `shown`: the paths of the cameras the page has, in their places. `onChange`: the page has got others (called while
 *  it is drawn, to set its own state with them). */
export function useCameraChoice(court: string, shown: string[], onChange?: () => void) {
  const router = useRouter();
  // the sheet: open for any place, or for the place of one camera (a tap on its name)
  const [open, setOpen] = useState<{ instead: string | null } | null>(null);
  // asked for, and not on the page yet
  const [want, setWant] = useState<string[] | null>(null);
  // the ones chosen here, the latest last: the camera chosen longest ago makes room for the next one
  const recent = useRef<string[]>([]);

  const key = shown.join();
  const [had, setHad] = useState(key);
  if (had !== key) {
    setHad(key);
    setWant(null);
    onChange?.();
  }
  const picked = want ?? shown;

  const show = (paths: string[]) => {
    setWant(paths);
    router.replace(remember(court, paths), { scroll: false });
  };
  return {
    open: open !== null,
    picked,
    start: (instead: string | null = null) => setOpen((o) => (o && instead === null ? null : { instead })),
    close: () => setOpen(null),
    /** A tap on a camera of the sheet (afterTap). */
    tap: (path: string) => {
      const instead = open?.instead ?? null;
      const next = afterTap(picked, path, recent.current, instead);
      if (instead !== null || next === picked) setOpen(null);
      if (next === picked) return;
      recent.current = [...recent.current.filter((p) => next.includes(p)), ...(next.includes(path) ? [path] : [])];
      show(next);
    },
    /** This camera alone. */
    only: (path: string) => {
      setOpen(null);
      show([path]);
    },
  };
}

/** In the header: how many of the court's cameras are on screen, and the way to the others. */
export function CameraButton({ choice, all, onOpen }: { choice: CameraChoice; all: CameraConfig[]; onOpen?: () => void }) {
  const t = useT();
  return (
    <button
      type="button"
      className="cam-open"
      aria-haspopup="dialog"
      aria-expanded={choice.open}
      aria-label={t("out.choose", { k: choice.picked.length, n: all.length })}
      title={t("out.why")}
      onClick={() => {
        onOpen?.();
        choice.start();
      }}
    >
      <Cctv className="icon" aria-hidden />
      <span className="cam-open-word">{t("c.allCameras")}</span>
      <span className="tabular-nums">
        {choice.picked.length} / {all.length}
      </span>
      <ChevronDown className="icon" aria-hidden />
    </button>
  );
}

/** Every camera of the court with its picture of the moment on screen: a sheet at the foot of the pictures, by the
 *  thumb; on a desk under its button. `at`: that moment (court clock, ms), null = now. */
export function CameraSheet({
  choice,
  all,
  at,
  onTap,
}: {
  choice: CameraChoice;
  all: CameraConfig[];
  at: number | null;
  onTap: (path: string) => void;
}) {
  const t = useT();
  const lang = useLang();
  const box = useRef<HTMLDivElement>(null);
  // the moment it was opened on: the pictures do not run on under a finger that is choosing
  const [still] = useState(() => (at === null ? `now.jpg?${Date.now()}` : `${Math.round(at / 1000) * 1000}.jpg`));
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus({ preventScroll: true });
    return () => {
      if (before?.isConnected) before.focus({ preventScroll: true });
    };
  }, []);
  // a tap anywhere else puts it away (but not one on what opens it, which has its own say)
  const { close } = choice;
  useEffect(() => {
    const h = (e: PointerEvent) => {
      if (!(e.target as Element).closest(".cam-sheet,.cam-open,.cam-name")) close();
    };
    document.addEventListener("pointerdown", h);
    return () => document.removeEventListener("pointerdown", h);
  }, [close]);
  return (
    <div
      ref={box}
      tabIndex={-1}
      className="cam-sheet"
      data-n={all.length}
      role="dialog"
      aria-label={t("rc.chooseCamera")}
      onKeyDown={(e) => {
        // (the pages have keys of their own: here Space chooses the camera, it does not start the replay)
        if (e.key === "Escape") close();
        e.stopPropagation();
      }}
    >
      <div className="cam-sheet-head">
        <b className="display">{t("c.allCameras")}</b>
        <span className="tabular-nums">
          {choice.picked.length} / {all.length}
        </span>
        <p>{t("out.why")}</p>
        <button type="button" aria-label={t("c.close")} onClick={close}>
          <X className="icon" aria-hidden />
        </button>
      </div>
      <div className="cam-wall">
        {all.map((c) => (
          <button key={c.path} type="button" className="cam-still" aria-pressed={choice.picked.includes(c.path)} onClick={() => onTap(c.path)}>
            <Still src={`/api/replay/${encodeURIComponent(c.path)}/thumb/at/${still}`} />
            <span className="cam-still-name">{shortLabel(lang, c)}</span>
            <Check className="cam-still-on" aria-hidden strokeWidth={3} />
          </button>
        ))}
      </div>
    </div>
  );
}

function Still({ src }: { src: string }) {
  const t = useT();
  const [state, setState] = useState<"coming" | "here" | "none">("coming");
  if (state === "none") {
    return (
      <span className="cam-still-none">
        <VideoOff aria-hidden />
        {t("out.noStill")}
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a session-checked still from our API, sized by its frame
    <img src={src} alt="" draggable={false} decoding="async" data-state={state} onLoad={() => setState("here")} onError={() => setState("none")} />
  );
}

/** The name over a picture: outside the club it is the way to another camera in that place. */
export function CameraName({ choice, cam, className, extra }: { choice: CameraChoice; cam: CameraConfig; className: string; extra?: string }) {
  const t = useT();
  const label = shortLabel(useLang(), cam);
  return (
    <button type="button" className={`cam-name ${className}`} aria-haspopup="dialog" aria-label={t("out.change", { label })} onClick={() => choice.start(cam.path)}>
      <span>
        {label}
        {extra}
      </span>
      <ChevronDown className="icon" aria-hidden />
    </button>
  );
}
