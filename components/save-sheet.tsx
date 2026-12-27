"use client";

import { useEffect, useRef, useState } from "react";
import { BookmarkPlus, Flag, X } from "lucide-react";
import { fmtClock } from "@/lib/time";
import { useT } from "@/lib/i18n/client";
import type { Key } from "@/lib/i18n/dictionary";
import type { Stretch } from "@/lib/replay-opening";
import { useSiteMode } from "./site-mode";

/** What a clip keeps before the moment and after it, in ms. (A stretch the picture has just run past ends before it.) */
export type ClipLength = { before: number; after: number };

/** How much of the recording a saved moment keeps around it. */
const LENGTHS: ClipLength[] = [
  { before: 6000, after: 4000 },
  { before: 8000, after: 8000 },
  { before: 20000, after: 10000 },
  { before: 45000, after: 15000 },
];
/** For the staff only, as the server has it (lib/clips.ts CLIP_MAX_S). */
const TWO_MINUTES: ClipLength = { before: 90000, after: 30000 };
/** One tap fills the label: what courtside disputes are usually about (dictionary keys `tag.*`: the label is then
 *  typed text, the club's data, in the language the quick label was tapped in). */
const TAGS: Key[] = ["tag.double", "tag.glass", "tag.net", "tag.mesh", "tag.let", "tag.potm"];

/** "Save this moment": a label (typed or one tap), how long a clip, then the
 *  console cuts every camera and shows the share link. A bottom sheet on a
 *  phone, a dialog on a bigger screen. `stretch`: what this replay was opened
 *  for, a rally or the last seconds: offered first, and chosen. It stays while
 *  the clip is cut (`busy`), and when that failed (`failed`: why, in words):
 *  what was typed is still there, and Save asks for the same clip again. `one`: the court has a single camera. */
export function SaveSheet({
  center,
  incident,
  stretch,
  one,
  inked = false,
  busy,
  failed,
  onCancel,
  onSave,
}: {
  center: number;
  incident: boolean;
  stretch: Stretch | null;
  one: boolean;
  /** Somebody drew on the picture near this moment. */
  inked?: boolean;
  busy: boolean;
  failed: string | null;
  onCancel: () => void;
  onSave: (label: string, len: ClipLength) => void;
}) {
  const t = useT();
  const { staff } = useSiteMode();
  const [label, setLabel] = useState("");
  const [whole] = useState<ClipLength | null>(() => stretch && { before: center - stretch.from, after: stretch.to - center });
  const [len, setLen] = useState(whole ?? LENGTHS[1]);
  const lengths = staff ? [...LENGTHS, TWO_MINUTES] : LENGTHS;
  const input = useRef<HTMLInputElement>(null);
  // the console re-renders ten times a second with a new onCancel each time
  const cancel = useRef(onCancel);
  useEffect(() => {
    cancel.current = onCancel;
  });

  useEffect(() => {
    // a phone opens the keyboard only for a focus inside a user gesture, so
    // this is for keyboards; on a phone the tags are the quick way
    if (window.matchMedia("(pointer: fine)").matches) input.current?.focus();
    const h = (e: KeyboardEvent) => e.key === "Escape" && cancel.current();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(label.trim(), len);
  };

  return (
    <div className="fixed inset-0 z-50 grid items-end sm:items-center justify-items-center sheet-backdrop" onClick={onCancel}>
      <form
        onSubmit={submit}
        onClick={(e) => e.stopPropagation()}
        className="sheet glass w-full sm:max-w-md short:!max-w-2xl rounded-t-[1.75rem] sm:rounded-[1.75rem] p-5 sm:p-6 space-y-4 short:!p-4 short:!space-y-3"
        style={{ paddingBottom: "max(1.25rem, env(safe-area-inset-bottom))" }}
        role="dialog"
        aria-modal="true"
        aria-labelledby="save-title"
      >
        <div className="flex items-start gap-3">
          <span className="grid place-items-center h-11 w-11 shrink-0 rounded-2xl bg-[var(--accent-2)] text-[var(--accent)]">
            <BookmarkPlus className="h-5 w-5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id="save-title" className="display text-3xl leading-none pt-1">
              {t("save.title")}
            </h2>
            <p className="text-sm muted flex items-center gap-1.5 pt-1 tabular-nums">
              {incident && <Flag className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden />}
              {len === whole
                ? `${fmtClock(center - len.before)} – ${fmtClock(center + len.after)}`
                : t(incident ? "save.aroundIncident" : "save.around", { clock: fmtClock(center) })}
            </p>
          </div>
          <button type="button" onClick={onCancel} className="!min-h-9 !px-2 btn-ghost" aria-label={t("save.close")}>
            <X className="icon" aria-hidden />
          </button>
        </div>

        {/* a phone on its side: the label on the left, length and buttons on
            the right, so nothing needs scrolling */}
        <div className="space-y-4 short:grid short:grid-cols-2 short:gap-5 short:space-y-0">
          <div className="space-y-4 short:space-y-2.5">
            <label className="block text-sm space-y-1.5">
              <span className="muted">{t("save.label")}</span>
              <input
                ref={input}
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                maxLength={80}
                placeholder={t("save.placeholder")}
                className="field"
              />
            </label>
            <div className="flex flex-wrap gap-1.5">
              {TAGS.map((tag) => {
                const text = t(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    className="seg !min-h-8 !px-3 !rounded-full text-xs"
                    aria-pressed={label === text}
                    onClick={() => setLabel(label === text ? "" : text)}
                  >
                    {text}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-4 short:space-y-2.5 short:flex short:flex-col short:justify-between">
            <div className="space-y-1.5">
              <span className="text-sm muted">{t("save.length")}</span>
              {whole && stretch && (
                <button type="button" className="seg w-full flex items-center justify-center gap-2" aria-pressed={len === whole} onClick={() => setLen(whole)}>
                  <span>{stretch.back ? t("save.last", { n: stretch.back }) : t("save.rally")}</span>
                  {!stretch.back && <span className="text-sm font-normal tabular-nums">{Math.round((whole.before + whole.after) / 1000)} {t("u.s")}</span>}
                </button>
              )}
              <div className={`grid ${staff ? "grid-cols-5 gap-1" : "grid-cols-4 gap-1.5"}`}>
                {lengths.map((l) => {
                  const s = (l.before + l.after) / 1000;
                  return (
                    <button key={s} type="button" className="seg px-0! whitespace-nowrap" aria-pressed={len === l} onClick={() => setLen(l)}>
                      {s < 60 ? `${s} ${t("u.s")}` : `${s / 60} ${t("rc.minUnit")}`}
                    </button>
                  );
                })}
              </div>
              {/* (the rally's seconds stand in the head: the line keeps its place, or the sheet jumps under the finger) */}
              <p className="text-xs muted min-h-4">
                {len !== whole && t(one ? "save.span1" : "save.span", { before: len.before / 1000, after: len.after / 1000 })}
              </p>
            </div>

            {inked && <p className="text-sm">{t("save.inked")}</p>}
            {failed && !busy && (
              <p className="text-sm text-[var(--danger-text)]" role="alert">
                {t("rc.couldNotSave", { msg: failed })}
              </p>
            )}
            <div className="grid grid-cols-[1fr_2fr] gap-2 pt-1">
              <button type="button" className="btn btn-ghost" onClick={onCancel}>
                {t(busy ? "c.close" : "c.cancel")}
              </button>
              <button type="submit" className="btn btn-brand" disabled={busy}>
                <BookmarkPlus className="icon" aria-hidden />
                {t(busy ? "rc.saving" : "save.submit")}
              </button>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
}
