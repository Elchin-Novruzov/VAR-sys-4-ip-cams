"use client";

import { createContext, useContext, type ReactNode } from "react";
import { useLang } from "@/lib/i18n/client";
import { camLabel } from "@/lib/i18n/translate";

/** Where this site runs and who looks at it, for the client components: given once by the dashboard layout, read
 *  where it matters. The defaults are our own server's: nothing below changes there. */
export type SiteMode = {
  /** On a court's own computer, without our database (lib/club-mode.ts). */
  club: boolean;
  /** The court's own touch screen, which players use without a login: its court ("court1", "-" = not known), else null. It
   *  may open that court's replay and live cameras only (lib/screen-rules.ts); what leads elsewhere is not drawn there. */
  screen: string | null;
  /** Such a screen on our own server (lib/court-screen.ts), where it is signed in like anybody: what the court website calls
   *  its court ("kort-2"). `screen` is set too; it has its clips there as well. Only there when it is so. */
  kiosk?: string;
  /** What the share links of clips start with; null = the address in this browser (lib/share-link.ts). */
  shareBase: string | null;
  /** Those links open on the club's Wi-Fi only, and the pages say so. */
  wifiOnly: boolean;
  /** Align is offered. The server takes a camera's correction from staff and admins only; our own server's page has
   *  always shown the button to everybody. */
  align: boolean;
  /** The club's staff or an admin: longer clips, and on a court's own computer the live pages. Only there when it is so. */
  staff?: true;
  /** This visitor is outside the club (lib/entrance.ts): never more than two videos at a time. Only there when it is so. */
  outside?: true;
  /** Where the court website is for this visitor, when he came from another address than this one (lib/ticket.ts): he is
   *  signed in there, and a court's touch screen has its page there. Only there when it is so. */
  home?: string;
  /** The club's courts, for the way from one to another (components/court-switch.tsx). Not on a court's own screen. */
  courts?: { slug: string; name: string }[];
};

const Mode = createContext<SiteMode>({ club: false, screen: null, shareBase: null, wifiOnly: false, align: true });

export function SiteModeProvider({ value, children }: { value: SiteMode; children: ReactNode }) {
  return <Mode.Provider value={value}>{children}</Mode.Provider>;
}

export function useSiteMode(): SiteMode {
  return useContext(Mode);
}

/** What every link to the court website begins with: it is at this address too, but whoever came from another one goes
 *  back there, or he would have to sign in a second time. */
export function useCourtSite(): string {
  return useSiteMode().home ?? "/court";
}

/** The page of the game on the court website: of the one that is on, or the results of `game`, which is over. (A screen on our
 *  server says its court: one computer can have two, and the page of a court goes on to the game that is on there.) */
export function useGamePage(game?: string | null): string {
  const { kiosk } = useSiteMode();
  return `${useCourtSite()}/#/${game ? `game/${game}` : kiosk ? `court/${kiosk}` : "live"}`;
}

/** A camera's name on the pages of a saved clip, in the visitor's language ("Camera 3", "Камера 3"). */
export function useCamName(): (label: string) => string {
  const lang = useLang();
  return (label) => camLabel(lang, label);
}

/** A way out of the court (the list of courts, the clips, the court website's other pages): not on its touch screen. */
export function NotOnScreen({ children }: { children: ReactNode }) {
  return useSiteMode().screen ? null : <>{children}</>;
}
