import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { clipsOf, listClips, serializeClips } from "@/lib/clips";
import { clipKeepDays, clubMode } from "@/lib/club-mode";
import { isDbConfigured } from "@/lib/mongodb";
import { ClipCard } from "@/components/clip-card";
import { DeleteClip } from "@/components/delete-clip";
import { PageBall } from "@/components/logo";
import { getT, type ServerT } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("clips.title") };
}

function Heading({ t }: { t: ServerT }) {
  return (
    <h1 className="display text-5xl sm:text-6xl rise">
      {t("clips.title")}
    </h1>
  );
}

/** So many on a page; the ones before them are one tap further, by the id of the last one shown (?before=). */
const ON_A_PAGE = 200;

export default async function ClipsPage({ searchParams }: { searchParams: Promise<{ before?: string | string[] }> }) {
  const [t, session, q] = await Promise.all([getT(), auth(), searchParams]);
  const before = typeof q.before === "string" && /^[0-9a-f]{24}$/.test(q.before) ? q.before : undefined;
  const role = session?.user?.role;
  const mayDelete = role === "admin" || role === "staff";
  // on a court's own computer the clips are files, and go by themselves after so many days (lib/clip-files.ts)
  const keep = clipKeepDays();
  const frame = (children: React.ReactNode) => (
    <div className="stage min-h-[calc(100dvh-var(--chrome-top))]">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-10 space-y-6 sm:space-y-8">{children}</div>
    </div>
  );

  if (!isDbConfigured() && !clubMode()) {
    return frame(
      <>
        <Heading t={t} />
        <p className="text-sm muted">{t("clips.noDb")}</p>
      </>,
    );
  }

  let clips;
  try {
    clips = await serializeClips(await listClips(ON_A_PAGE + 1, before, clipsOf(session?.user)));
  } catch (e) {
    return frame(
      <>
        <Heading t={t} />
        <p className="alert text-sm rounded-xl px-3 py-2">{t("clips.dbDown", { msg: (e as Error).message })}</p>
      </>,
    );
  }

  // (the last of the older ones were deleted, or went by themselves)
  if (before && clips.length === 0) redirect("/clips");
  const more = clips.length > ON_A_PAGE;
  clips = clips.slice(0, ON_A_PAGE);

  return frame(
    <>
      <div className="space-y-2">
        <Heading t={t} />
        {keep !== null && <p className="text-sm muted rise">{t("clips.keep", { n: keep })}</p>}
      </div>
      {clips.length === 0 && (
        <div className="card rise p-8 sm:p-12 text-center space-y-3" style={{ ["--d" as string]: "140ms" }}>
          <PageBall size={56} className="mx-auto" />
          <h2 className="display text-3xl">{t("clips.emptyTitle")}</h2>
          <p className="text-sm muted">{t("clips.emptyText")}</p>
        </div>
      )}
      <ul className="grid gap-3 sm:gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {clips.map((c, i) => (
          <li key={c.id} className="rise relative" style={{ ["--d" as string]: `${120 + Math.min(i, 12) * 50}ms` }}>
            <ClipCard clip={c} bin={mayDelete} />
            {mayDelete && <DeleteClip id={c.id} label={c.label} inList />}
          </li>
        ))}
      </ul>
      {more && (
        <div className="flex justify-center">
          <Link href={`/clips?before=${clips[clips.length - 1].id}`} className="btn btn-ghost">
            {t("clips.older")}
          </Link>
        </div>
      )}
    </>,
  );
}
