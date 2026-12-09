import { redirect } from "next/navigation";
import { getCourts } from "@/lib/courts";

/** `/replay`: the replay of the club's court (the list when there are several). The address the court pages' menu
 *  uses (one website, 2026-12-09): they do not know this site's court names. */
export default async function ReplayShortcut() {
  const courts = await getCourts();
  redirect(courts.length === 1 ? `/courts/${courts[0].slug}` : "/courts");
}
