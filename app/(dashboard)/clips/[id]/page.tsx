import { notFound } from "next/navigation";
import { auth } from "@/auth";
import { clipsOf, getClipFor, serializeClips } from "@/lib/clips";
import { ClipPlayers } from "@/components/clip-players";
import { DeleteClip } from "@/components/delete-clip";

export const dynamic = "force-dynamic";

export default async function ClipPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = (await auth())?.user;
  const clip = await getClipFor(id, clipsOf(user));
  if (!clip) notFound();
  const [s] = await serializeClips([clip]);
  const role = user?.role;
  return (
    <ClipPlayers clip={s} fileBase={`/api/clips/${s.id}/file`} showShare>
      {(role === "admin" || role === "staff") && <DeleteClip id={s.id} label={s.label} />}
    </ClipPlayers>
  );
}
