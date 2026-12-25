"use client";

import { createContext, useContext } from "react";
import type { Picture } from "@/lib/own-club";

/** The club's logo for what the browser draws by itself (the error page, the bouncing ball): the root layout hands it
 *  over, because lib/own-club.ts reads the server's settings. */
export type ClubLook = { name: string; logo: Picture | null; plainBall: boolean };

/** Without the layout there is only app/global-error.tsx, whose logo has an address that fits every club
 *  (app/club/[file]). */
const Look = createContext<ClubLook | null>(null);

export function ClubLookProvider({ value, children }: { value: ClubLook; children: React.ReactNode }) {
  return <Look.Provider value={value}>{children}</Look.Provider>;
}

export const useClubLook = () => useContext(Look);
