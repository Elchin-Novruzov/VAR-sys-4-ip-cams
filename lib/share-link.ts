import { createSocket } from "node:dgram";
import { networkInterfaces } from "node:os";
import { clubMode, publicUrl } from "./club-mode";
import { qrCode, type Qr } from "./qr";

/**
 * The address a saved clip is opened with on somebody else's phone. PUBLIC_URL when the site has one (the court's
 * permanent address), else the address in the visitor's own browser, which on a court's own computer is one of the
 * club's network: it opens on the club's Wi-Fi only, and the pages say so.
 *
 * One address must never be given away: the screen at the court may show this site as 127.0.0.1, which on a phone is
 * the phone itself. Then this computer's address in the club's network takes its place.
 */
export type ShareBase = {
  /** Null = the visitor's browser knows it best (window.location.origin). */
  base: string | null;
  /** The link opens in the club's network only. */
  wifiOnly: boolean;
};

const LOOPBACK = /^(?:localhost|127(?:\.\d+){3}|\[::1\])$/i;

/** `h` = the request's headers. */
export async function shareBase(h: Headers, club: boolean): Promise<ShareBase> {
  const set = publicUrl();
  if (set) return { base: set, wifiOnly: false };
  if (!club) return { base: null, wifiOnly: false };
  const here = asked(h);
  if (!here || !LOOPBACK.test(here.hostname)) return { base: null, wifiOnly: true };
  const lan = await lanAddress();
  return { base: lan ? `http://${lan}${here.port ? `:${here.port}` : ""}` : null, wifiOnly: true };
}

/** The clip's link and its QR code, for a court's touch screen: on its own computer, or on our server (lib/court-screen.ts). */
export async function shareLink(h: Headers, token: string): Promise<{ url: string; wifiOnly: boolean; qr: Qr | null } | null> {
  const { base, wifiOnly } = await shareBase(h, clubMode());
  const at = base ?? asked(h)?.origin;
  if (!at) return null;
  const url = `${at}/share/${token}`;
  return { url, wifiOnly, qr: qrCode(url) };
}

/** The address the visitor asked for, from the headers the front passes on. */
function asked(h: Headers): URL | null {
  const host = (h.get("x-forwarded-host") ?? h.get("host") ?? "").split(",")[0].trim();
  const proto = (h.get("x-forwarded-proto") ?? "http").split(",")[0].trim();
  try {
    return new URL(`${proto === "https" ? "https" : "http"}://${host}`);
  } catch {
    return null;
  }
}

/** This computer's address in the club's network. The one the way out of the network leaves from (nothing is sent:
 *  the system only says which of its addresses it would use); with no way out, the first private one. */
async function lanAddress(): Promise<string | null> {
  const out = await new Promise<string | null>((done) => {
    const s = createSocket("udp4");
    const end = (address: string | null) => {
      s.close();
      done(address);
    };
    s.once("error", () => end(null));
    // (an address reserved for documents: it belongs to nobody)
    s.connect(9, "192.0.2.1", () => end(s.address().address));
  }).catch(() => null);
  if (out && isPrivate(out)) return out;
  for (const list of Object.values(networkInterfaces())) {
    for (const a of list ?? []) if (a.family === "IPv4" && !a.internal && isPrivate(a.address)) return a.address;
  }
  return null;
}

const isPrivate = (a: string) => /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(a);
