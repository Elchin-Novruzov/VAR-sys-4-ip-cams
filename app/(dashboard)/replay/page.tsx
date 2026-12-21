import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getCourts } from "@/lib/courts";
import { COURT_COOKIE, pickCourt } from "@/lib/last-court";

/** `/replay`: the replay of the club's court: the only one, else `?court=` (the court website's tablet), else the court
 *  last opened, else the list. The address the court pages' menu uses (one website, 2026-12-09): they do not know
 *  this site's court names. */
export default async function ReplayShortcut({ searchParams }: { searchParams: Promise<{ court?: string }> }) {
  const slugs = (await getCourts()).map((c) => c.slug);
  const asked = (await searchParams).court;
  const slug = pickCourt(slugs, slugs.includes(asked ?? "") ? asked : (await cookies()).get(COURT_COOKIE)?.value);
  redirect(slug ? `/courts/${slug}` : "/courts");
}
