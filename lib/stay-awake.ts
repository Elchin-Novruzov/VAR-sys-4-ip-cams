import { useEffect } from "react";

/** The screen stays on while a picture plays: a tablet on its stand and a phone on the bench would go dark in the middle
 *  of a rally, because nobody touches them and these videos have no sound. It stays on five minutes longer after a pause
 *  or a touch (a stopped picture is being looked at), then the device may sleep as it always does. */
export class StayAwake {
  private lock: Pick<WakeLockSentinel, "released" | "release"> | null = null;
  private asking = false;
  private until = 0;

  /** `ask`: the browser's own wake lock. It says no to a page nobody sees, and Safari does until the screen is touched. */
  constructor(private ask: () => Promise<Pick<WakeLockSentinel, "released" | "release">>) {}

  /** A picture plays (or not) at `now` (ms); `touched`: somebody has just touched the screen. */
  look(plays: boolean, now: number, touched = false) {
    if (plays || touched) this.until = now + AFTER_MS;
    if (now >= this.until) this.let();
    else if (!this.asking && (!this.lock || this.lock.released)) {
      this.asking = true;
      // (refused, or taken away with the page out of sight: the next look or the next touch asks again)
      this.ask()
        .then((lock) => {
          this.lock = lock;
          if (!this.until) this.let(); // (it came too late: the page is gone, or was still for too long)
        })
        .catch(() => {})
        .finally(() => (this.asking = false));
    }
  }

  /** The screen may go dark. */
  let() {
    this.until = 0;
    if (this.lock && !this.lock.released) this.lock.release().catch(() => {});
    this.lock = null;
  }
}
const AFTER_MS = 5 * 60_000;
const LOOK_MS = 5000;

/** Keeps the screen on while a video of this page plays (`StayAwake`). Needs https, as every wake lock does. */
export function useStayAwake() {
  useEffect(() => {
    if (!("wakeLock" in navigator)) return;
    const awake = new StayAwake(() => navigator.wakeLock.request("screen"));
    const look = (touched: boolean) => {
      if (document.visibilityState !== "visible") return;
      awake.look([...document.querySelectorAll("video")].some((v) => !v.paused && v.readyState > 1), performance.now(), touched);
    };
    const touch = () => look(true);
    const back = () => look(false);
    const id = setInterval(back, LOOK_MS);
    // (in the touch itself: Safari gives it nowhere else)
    document.addEventListener("pointerup", touch, true);
    document.addEventListener("visibilitychange", back);
    return () => {
      clearInterval(id);
      document.removeEventListener("pointerup", touch, true);
      document.removeEventListener("visibilitychange", back);
      awake.let();
    };
  }, []);
}
