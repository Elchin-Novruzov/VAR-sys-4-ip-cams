import Image from "next/image";
import { ownClub } from "@/lib/own-club";
import { Ball, LogoPicture } from "./brand";

/** The marks of the club whose computer this is (lib/own-club.ts). Server components: what the browser draws by
 *  itself, the error page and the bouncing ball, asks components/club-look.tsx. */

export function Logo({ height, className }: { height?: number; className?: string }) {
  const { name, logo } = ownClub();
  return <LogoPicture name={name} logo={logo} height={height} className={className} />;
}

/** The small one where the logo has no room: the first club's ball, another club's square picture. */
export function Mark({ size, className }: { size: number; className?: string }) {
  const { first, badge } = ownClub();
  if (first || !badge) return <Ball size={size} plain={!first} className={className} />;
  return <Image src={badge.src} alt="" aria-hidden width={size} height={size} unoptimized className={`rounded-lg ${className ?? ""}`} />;
}

/** A ball that only decorates a page. The first club's ball is a part of its logo, so the others get a plain one. */
export function PageBall({ size, className }: { size: number; className?: string }) {
  return <Ball size={size} plain={!ownClub().first} className={className} />;
}
