import { redirect } from "next/navigation";
import { getCourts } from "@/lib/courts";

/** `/cameras`: the court's cameras live (the list when there are several). The address the court pages' menu uses
 *  (one website, 2026-12-09): they do not know this site's court names. */
export default async function CamerasShortcut() {
  const courts = await getCourts();
  redirect(courts.length === 1 ? `/courts/${courts[0].slug}/live` : "/courts");
}
