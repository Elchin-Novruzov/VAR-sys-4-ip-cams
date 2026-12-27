import Link from "next/link";
import { Clapperboard } from "lucide-react";
import type { SerializedClip } from "@/lib/types";
import { byClubClock, fmtBytes, fmtDateTime, fmtDuration } from "@/lib/time";
import { getT } from "@/lib/i18n/server";
import { fmtDay } from "@/lib/i18n/day";
import { camLabel, translateKnown } from "@/lib/i18n/translate";
import { clubMode } from "@/lib/club-mode";
import { ClipStill } from "./clip-still";
import "./clip-card.css";

/** One saved moment in the list: its picture, what it is, when and where. Server component. The label is the club's data: the default one and the
 *  quick labels the save sheet offers show in the visitor's language, whatever else was typed stays as typed; a rally saved with one touch has the
 *  score after it as its label. `bin`: leave the lower right corner free for the bin (components/delete-clip.tsx: a button cannot be inside this
 *  link). */
export async function ClipCard({ clip: c, bin = false }: { clip: SerializedClip; bin?: boolean }) {
  const t = await getT();
  const units = { kb: t("u.kb"), mb: t("u.mb") };
  const start = byClubClock(new Date(c.start).getTime(), clubMode());
  const bytes = fmtBytes(c.cameras.reduce((sum, cam) => sum + cam.bytes, 0), units);
  const label = translateKnown(t.lang, c.label || "Saved moment");
  return (
    <Link href={`/clips/${c.id}`} className="clip-card card card-hover">
      <span className="clip-pic">
        <Clapperboard aria-hidden />
        <ClipStill id={c.id} />
        <span className="clip-len">{fmtDuration(c.durationSec)}</span>
      </span>
      <span className={`clip-say${bin ? " has-bin" : ""}`}>
        <b className={/^\D{0,8}\d[\d\s–-]*$/.test(label) ? "is-score display" : ""}>{label}</b>
        <span>
          {fmtDay(start, t.lang)}, {fmtDateTime(start).slice(11, 16)} · <span className="whitespace-nowrap">{c.court ?? c.courtSlug}</span>
        </span>
        <small>
          {c.cameras.length > 1 ? t("clip.cams", { n: c.cameras.length }) : c.cameras[0] ? camLabel(t.lang, c.cameras[0].label) : ""} · {bytes}
        </small>
      </span>
    </Link>
  );
}
