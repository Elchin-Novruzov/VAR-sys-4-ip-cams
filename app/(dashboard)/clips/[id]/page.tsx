import { cookies, headers } from "next/headers";
import { notFound } from "next/navigation";
import { auth } from "@/auth";
import { clipsOf, getClipFor, serializeClips } from "@/lib/clips";
import { clubMode } from "@/lib/club-mode";
import { SCREEN_COOKIE, screenSlug } from "@/lib/court-screen";
import { shareLink } from "@/lib/share-link";
import { ClipPlayers } from "@/components/clip-players";
import { DeleteClip } from "@/components/delete-clip";
import "@/components/clip-card.css";

export const dynamic = "force-dynamic";

export default async function ClipPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = (await auth())?.user;
  const clip = await getClipFor(id, clipsOf(user));
  if (!clip) notFound();
  const [s] = await serializeClips([clip]);
  const role = user?.role;
  // a court's own screen on our server: the clip goes to a phone by a code, and nobody deletes one there
  const kiosk = !clubMode() && (role === "screen" || screenSlug((await cookies()).get(SCREEN_COOKIE)?.value));
  if (kiosk) return <ClipPlayers clip={s} fileBase={`/api/clips/${s.id}/file`} showShare share={await shareLink(await headers(), s.shareToken)} />;
  return (
    <ClipPlayers clip={s} fileBase={`/api/clips/${s.id}/file`} showShare>
      {(role === "admin" || role === "staff") && <DeleteClip id={s.id} label={s.label} />}
    </ClipPlayers>
  );
}
