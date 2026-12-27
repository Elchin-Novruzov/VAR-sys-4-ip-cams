import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { CLIP_MAX_S, clipsOf, createClip, listClips, saveOnce, serializeClips, takeScreenSave } from "@/lib/clips";
import { SCREEN_COOKIE, screenSlug } from "@/lib/court-screen";
import { getCourt } from "@/lib/courts";
import { screenRefused } from "@/lib/screen-session";
import { shareLink } from "@/lib/share-link";

export const dynamic = "force-dynamic";

const TOO_MANY = "too many clips this hour";

/** The clips of whoever asks: a player's own, all of them for staff and admins. */
export async function GET() {
  try {
    return NextResponse.json({ clips: await serializeClips(await listClips(200, undefined, clipsOf((await auth())?.user))) });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 503 });
  }
}

/** POST { courtSlug, start: ISO, durationSec, label, at?: ISO, save?: string } → cuts every camera of
 *  the court for that range (a minute at most, two for staff) and keeps the files. `at` is the moment it is for: the
 *  answer's clip says when that, or more than a little of the rest, was not recorded (`missing`, lib/clip-clock.ts).
 *  `save` is the number of this one save: sent again with the same one it is the same clip (lib/clips.ts saveOnce).
 *
 *  The court's own touch screen (club mode, lib/screen-rules.ts) saves for its own court only, and
 *  30 clips an hour; its answer brings the share link and its QR code, for the players' phones (lib/share-link.ts).
 *  A court's screen on our own server (lib/court-screen.ts) gets the link and the code too. */
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const body = (await req.json().catch(() => null)) as
    | { courtSlug?: unknown; start?: unknown; durationSec?: unknown; label?: unknown; at?: unknown; save?: unknown }
    | null;
  const courtSlug = typeof body?.courtSlug === "string" ? body.courtSlug : "";
  const start = new Date(typeof body?.start === "string" ? body.start : "");
  const durationSec = Number(body?.durationSec);
  const label = typeof body?.label === "string" ? body.label.slice(0, 80) : "";
  const at = new Date(typeof body?.at === "string" ? body.at : "");
  const owner = clipsOf(session.user);
  const by = session.user.id; // (an account's e-mail address may change, its id does not)
  const save = typeof body?.save === "string" && /^[0-9a-f]{16,64}$/.test(body.save) ? `${by} ${body.save}` : null;

  const refused = await screenRefused(courtSlug);
  if (refused) return refused;
  if (!(await getCourt(courtSlug))) return NextResponse.json({ error: "unknown court" }, { status: 404 });
  if (Number.isNaN(start.getTime()) || !(durationSec >= 2) || durationSec > (owner ? CLIP_MAX_S.all : CLIP_MAX_S.staff)) {
    return NextResponse.json({ error: "bad start or duration" }, { status: 400 });
  }

  const screen = session.user.role === "screen";
  try {
    const clip = await saveOnce(save, async () => {
      const turn = screen ? await takeScreenSave(courtSlug) : null;
      if (turn && !turn.ok) throw new Error(TOO_MANY);
      return createClip({
        courtSlug,
        start,
        durationSec,
        ...(at >= start && at.getTime() <= start.getTime() + durationSec * 1000 ? { at } : {}),
        label,
        createdBy: by,
        screen,
      }).catch((e) => {
        turn?.giveBack();
        throw e;
      });
    });
    const kiosk = screenSlug((await cookies()).get(SCREEN_COOKIE)?.value);
    const share = screen || kiosk ? await shareLink(req.headers, clip.shareToken) : null;
    return NextResponse.json({ clip: (await serializeClips([clip]))[0], ...(share ? { share } : {}) }, { status: 201 });
  } catch (e) {
    const error = (e as Error).message;
    return NextResponse.json({ error }, { status: error === TOO_MANY ? 429 : 503 });
  }
}
