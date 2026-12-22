import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getCourts } from "@/lib/courts";
import { getT } from "@/lib/i18n/server";
import { COURT_COOKIE, pickCourt } from "@/lib/last-court";
import { CourtChooser } from "../cameras/court-chooser";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("nav.replay") };
}

/** `/replay`: the replay of the club's court: the only one, else `?court=` (the court website's tablet), else the court
 *  last opened, else a chooser (`?pick` shows it anyway, to change court). The address the court pages' menu uses
 *  (one website, 2026-12-09): they do not know this site's court names. */
export default async function ReplayShortcut({ searchParams }: { searchParams: Promise<{ court?: string; pick?: string }> }) {
  const [courts, query, t] = await Promise.all([getCourts(), searchParams, getT()]);
  const slugs = courts.map((c) => c.slug);
  const asked = query.court && slugs.includes(query.court) ? query.court : undefined;
  const slug =
    slugs.length === 1 || query.pick === undefined ? pickCourt(slugs, asked ?? (await cookies()).get(COURT_COOKIE)?.value) : null;
  if (slug) redirect(`/courts/${slug}`);
  return <CourtChooser courts={courts} title={t("nav.replay")} href={(s) => `/courts/${s}`} t={t} />;
}
