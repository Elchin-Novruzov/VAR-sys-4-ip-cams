import Link from "next/link";
import { ArrowUpRight, Clapperboard } from "lucide-react";
import type { SerializedClip } from "@/lib/types";
import { fmtBytes, fmtDateTime, fmtDuration } from "@/lib/time";
import { getT } from "@/lib/i18n/server";
import { translateKnown } from "@/lib/i18n/translate";

/** One saved moment in a list (the clips page, "recently saved" on the
 *  courts page). Server component. The label is the club's data: the default one and the quick labels the save
 *  sheet offers show in the visitor's language, whatever else was typed stays as typed. */
export async function ClipCard({ clip: c }: { clip: SerializedClip }) {
  const t = await getT();
  const units = { kb: t("u.kb"), mb: t("u.mb") };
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
          {fmtDateTime(new Date(c.start).getTime())} · {fmtDuration(c.durationSec)} · {c.courtSlug}
        </span>
        <span className="flex flex-wrap gap-1 pt-1">
          {c.cameras.map((cam) => (
            <span key={cam.path} className="pill pill-quiet !font-medium !text-[0.7rem]">
              {cam.label} · {fmtBytes(cam.bytes, units)}
            </span>
          ))}
        </span>
      </span>
    </Link>
  );
}
