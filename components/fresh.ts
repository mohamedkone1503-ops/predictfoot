// Lists of matches go stale as kick-offs pass: download them again when the app comes back
// to the screen (after a minute away) and every 5 minutes while it stays visible.
import { phaseOf } from "@/lib/phase";
import type { Fixture } from "@/lib/types";

export const FRESH_MS = 5 * 60e3;

/** Calls `pull` now, then again as described above. Returns the cleanup for useEffect. */
export function keepFresh(pull: () => void): () => void {
  let last = Date.now();
  pull();
  const go = () => { last = Date.now(); pull(); };
  const onShow = () => { if (document.visibilityState === "visible" && Date.now() - last > 60e3) go(); };
  document.addEventListener("visibilitychange", onShow);
  const timer = setInterval(() => { if (document.visibilityState === "visible") go(); }, FRESH_MS);
  return () => { document.removeEventListener("visibilitychange", onShow); clearInterval(timer); };
}

/** Not kicked off yet, at the time of the call (the page may have stayed open). */
export const notStarted = (f: Pick<Fixture, "date" | "hs" | "as">) => phaseOf(f, Date.now()) === "upcoming";
