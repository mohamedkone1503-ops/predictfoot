// Pure rule of the free daily pick (no server imports, so it can be unit tested).
import type { RelOut } from "./service";

export type Saved = { day: string; pick: RelOut };

const parisDay = (t: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date(t));

/** Pure part: today's pick from what was saved, or a new one from the ranking. */
export function choosePick(saved: Saved | null, data: { matches: RelOut[] }, now: number): { pick: RelOut | null; fresh: Saved | null } {
  const today = parisDay(now);
  if (saved && saved.day === today) return { pick: saved.pick, fresh: null };
  const top = data.matches[0];
  return top ? { pick: top, fresh: { day: today, pick: top } } : { pick: null, fresh: null };
}

