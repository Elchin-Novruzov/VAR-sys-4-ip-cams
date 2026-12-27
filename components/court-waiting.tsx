import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { CourtArt } from "@/components/brand";
import { RefreshWhileVisible } from "@/components/control-room";
import { NotOnScreen } from "@/components/site-mode";
import { getT } from "@/lib/i18n/server";
import { clubLabel } from "@/lib/i18n/translate";
import type { CourtConfig } from "@/lib/types";

/** The Live and Replay pages of a court no camera has ever connected to: nothing is broken, so one calm
 *  line and the way back, not an empty black tile with dead buttons. */
export async function CourtWaiting({ court }: { court: CourtConfig }) {
  const t = await getT();
  return (
    <div className="stage min-h-[calc(100dvh-var(--chrome-top))] grid place-items-center px-6 py-10 text-center">
      <div className="w-full max-w-[30rem] flex flex-col items-center gap-5">
        <CourtArt rally={false} className="w-full max-w-[22rem] block opacity-40" />
        <div className="space-y-1">
          <h1 className="text-lg font-semibold text-balance">{t("cr.notConnected", { court: court.name })}</h1>
          <p className="text-sm muted">{clubLabel(t.lang, court.club)}</p>
        </div>
        <NotOnScreen>
          <Link href="/courts" className="btn btn-ghost">
            <ArrowLeft className="icon" aria-hidden />
            {t("nf.back")}
          </Link>
        </NotOnScreen>
      </div>
      <RefreshWhileVisible seconds={10} />
    </div>
  );
}
