import type { Fixture } from "./types";

/**
 * Where a match stands right now, from its kick-off time and its score.
 * - upcoming: not started, a pre-match bet is still possible.
 * - live: kicked off less than LIVE_MS ago and no final score yet.
 * - over: final score known, or kicked off more than LIVE_MS ago (90 minutes, half-time and
 *   stoppage time are long past, even if the score has not reached us yet).
 * Lists shared by every visitor are computed every hour or two: this is applied again on
 * each request (and on the phone) so a match never stays listed after kick-off.
 */
export const LIVE_MS = 2 * 3600e3;
export type MatchPhase = "upcoming" | "live" | "over";

export function phaseOf(f: Pick<Fixture, "date" | "hs" | "as">, now = Date.now()): MatchPhase {
  if (f.hs != null && f.as != null) return "over";
  const t = Date.parse(f.date);
  if (t > now) return "upcoming";
  return now - t < LIVE_MS ? "live" : "over";
}
