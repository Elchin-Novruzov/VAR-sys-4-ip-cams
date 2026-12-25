import { clubFile, ownClub } from "@/lib/own-club";

export const dynamic = "force-dynamic";

const PNG = "image/png";

/** Another club's logo and small picture (lib/own-club.ts), public like the pictures in public/. Their addresses name
 *  their content, so a browser keeps them. `/club/logo.png` is the logo of whichever club this is, for the one page
 *  that cannot know it: app/global-error.tsx. */
export async function GET(_req: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const plain = file === "logo.png";
  const { logo } = ownClub();
  const own = plain ? logo?.src.split("/").pop() ?? "" : file;
  const data = clubFile(own);
  if (data) return new Response(data, { headers: { "Content-Type": PNG, "Cache-Control": plain ? "no-cache" : "public, max-age=31536000, immutable" } });
  // (an address without a host: this site stands behind another one, and does not know what it is called there)
  if (plain && logo) return new Response(null, { status: 307, headers: { Location: logo.src, "Cache-Control": "no-cache" } });
  return new Response("Not found", { status: 404, headers: { "Content-Type": "text/plain", "Cache-Control": "no-store" } });
}
