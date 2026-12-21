import type { Metadata } from "next";
import { listClips, serializeClip } from "@/lib/clips";
import { isDbConfigured } from "@/lib/mongodb";
import { Ball } from "@/components/brand";
import { ClipCard } from "@/components/clip-card";
import { getT, type ServerT } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("clips.title") };
}

function Heading({ t }: { t: ServerT }) {
  return (
    <div className="space-y-1">
      <div className="eyebrow rise">Padel Center Baku · VAR</div>
      <h1 className="display text-6xl sm:text-7xl rise" style={{ ["--d" as string]: "60ms" }}>
        {t("clips.title")}
      </h1>
    </div>
  );
}

export default async function ClipsPage() {
  const t = await getT();
  const frame = (children: React.ReactNode) => (
    <div className="stage min-h-[calc(100dvh-var(--chrome-top))]">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-10 space-y-6 sm:space-y-8">{children}</div>
    </div>
  );

  if (!isDbConfigured()) {
    return frame(
      <>
        <Heading t={t} />
        <p className="text-sm muted">{t("clips.noDb")}</p>
      </>,
    );
  }

  let clips;
  try {
    clips = (await listClips()).map(serializeClip);
  } catch (e) {
    return frame(
      <>
        <Heading t={t} />
        <p className="alert text-sm rounded-xl px-3 py-2">{t("clips.dbDown", { msg: (e as Error).message })}</p>
      </>,
    );
  }

  return frame(
    <>
      <Heading t={t} />
      {clips.length === 0 && (
        <div className="card rise p-8 sm:p-12 text-center space-y-3" style={{ ["--d" as string]: "140ms" }}>
          <Ball size={56} className="mx-auto" />
          <h2 className="display text-3xl">{t("clips.emptyTitle")}</h2>
          <p className="text-sm muted">{t("clips.emptyText")}</p>
        </div>
      )}
      <ul className="grid gap-3 sm:gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {clips.map((c, i) => (
          <li key={c.id} className="rise" style={{ ["--d" as string]: `${120 + Math.min(i, 12) * 50}ms` }}>
            <ClipCard clip={c} />
          </li>
        ))}
      </ul>
    </>,
  );
}
