import Link from "next/link";
import { ArrowUpRight, Clapperboard } from "lucide-react";
import type { SerializedClip } from "@/lib/types";
import { byClubClock, fmtBytes, fmtDateTime, fmtDuration } from "@/lib/time";
import { getT } from "@/lib/i18n/server";
import { fmtDay } from "@/lib/i18n/day";
import { camLabel, translateKnown } from "@/lib/i18n/translate";
import { clubMode } from "@/lib/club-mode";

/** One saved moment in a list (the clips page, "recently saved" on the
 *  courts page). Server component. The label is the club's data: the default one and the quick labels the save
 *  sheet offers show in the visitor's language, whatever else was typed stays as typed. `bin`: leave the lower right
 *  corner free for the bin (components/delete-clip.tsx: a button cannot be inside this link). */
export async function ClipCard({ clip: c, bin = false }: { clip: SerializedClip; bin?: boolean }) {
  const t = await getT();
  const club = clubMode();
  const units = { kb: t("u.kb"), mb: t("u.mb") };
  const start = byClubClock(new Date(c.start).getTime(), club);
  return (
    <Link href={`/clips/${c.id}`} className="card card-hover group flex gap-4 p-4 h-full">
      <span className="grid place-items-center h-12 w-12 shrink-0 rounded-2xl bg-[var(--accent-2)] text-[var(--accent)] transition-transform group-hover:-rotate-6 group-hover:scale-105">
        <Clapperboard className="h-5 w-5" aria-hidden />
      </span>
      <span className="min-w-0 flex-1 space-y-1">
        <span className="flex items-start gap-2">
          <span className="font-semibold leading-snug flex-1 min-w-0 break-words">{translateKnown(t.lang, c.label || "Saved moment")}</span>
          <ArrowUpRight
            className="icon muted shrink-0 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:!text-[var(--accent)]"
            aria-hidden
          />
        </span>
        <span className="block text-sm muted">
          {fmtDay(start, t.lang)}, {fmtDateTime(start).slice(11)} · {fmtDuration(c.durationSec)} · <span className="inline-block">{c.court ?? c.courtSlug}</span>
        </span>
        <span className={`flex flex-wrap gap-1 pt-1${bin ? " pr-9" : ""}`}>
          {club && c.cameras.length > 3 ? (
            // a court's own computer saves four to ten cameras: their names one by one were most of the card
            <span className="pill pill-quiet !font-medium !text-[0.7rem]">
              {t("clip.cams", { n: c.cameras.length })} · {fmtBytes(c.cameras.reduce((sum, cam) => sum + cam.bytes, 0), units)}
            </span>
          ) : (
            c.cameras.map((cam) => (
              <span key={cam.path} className="pill pill-quiet !font-medium !text-[0.7rem]">
                {club ? camLabel(t.lang, cam.label) : cam.label} · {fmtBytes(cam.bytes, units)}
              </span>
            ))
          )}
        </span>
      </span>
    </Link>
  );
}
