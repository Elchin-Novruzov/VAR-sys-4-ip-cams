import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { CourtArt } from "@/components/brand";
import type { ServerT } from "@/lib/i18n/server";
import { clubLabel } from "@/lib/i18n/translate";
import { mediamtxStatus } from "@/lib/mediamtx";
import type { CourtConfig } from "@/lib/types";

/** Cameras and Replay with no court chosen yet (no court of this page, none remembered): "Which court?", each court
 *  drawn, never a silent jump to the court list or to some other court (2026-12-22). Court and club names are the
 *  club's data, shown as written. */
export async function CourtChooser({
  courts,
  title,
  href,
  t,
}: {
  courts: CourtConfig[];
  title: string;
  href: (slug: string) => string;
  t: ServerT;
}) {
  const { publishing } = await mediamtxStatus();
  return (
    <div className="stage min-h-[calc(100dvh-var(--chrome-top))]">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-10 space-y-6 sm:space-y-8">
        <div className="space-y-3">
          <h1 className="display text-4xl sm:text-6xl">{title}</h1>
          <p className="muted sm:text-lg">{t("pick.title")}</p>
        </div>
        <ul>
          {courts.map((court) => {
            const live = court.cameras.filter((c) => publishing.includes(c.path)).length;
            return (
              <li key={court.slug}>
                <Link href={href(court.slug)} prefetch={false} className="court-pick">
                  <span className="court-pick-art block">
                    <CourtArt className="block w-full" rally={false} />
                  </span>
                  <span className="min-w-0 space-y-1">
                    <span className="display block">{court.name}</span>
                    <span className="block text-sm muted">{clubLabel(t.lang, court.club)}</span>
                    <span className="flex items-center gap-2 text-sm pt-1">
                      <span className={`dot ${live ? "on" : ""}`} aria-hidden />
                      {live ? t("courts.liveOf", { k: live, n: court.cameras.length }) : <span className="muted">{t("courts.noStream")}</span>}
                    </span>
                  </span>
                  <ChevronRight className="go" aria-hidden />
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
