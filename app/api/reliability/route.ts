import { bad, guard, json } from "@/lib/http";
import { currentAccount, isPaid } from "@/lib/account";
import { dailyReliability } from "@/lib/service";
import { freePickOfDay } from "@/lib/freePick";

/**
 * The safest matches of the day, ranked by the reliability index. Subscribers only: everyone
 * else gets how many matches were ranked and the fixtures in kick-off order (public
 * information), never an index, a ranking, a market or an explanation.
 * Free accounts (signed in, no subscription) also get one safe pick a day, fixed once per
 * Paris day (lib/freePick): once its match has kicked off it is sent as `freeDone` and no
 * other pick is offered before tomorrow. Signed-out visitors get none.
 */
export async function GET() {
  return guard(async () => {
    const [data, acc] = await Promise.all([dailyReliability(), currentAccount()]);
    // Nothing for signed-out visitors (Mohamed 2026-12-05): an account is needed.
    if (acc === null) return bad("Connecte-toi pour accéder à PredictFoot.", 401);
    if (isPaid(acc)) return json({ ...data, locked: false });
    const { free, done } = acc ? await freePickOfDay(data) : { free: null, done: null };
    return json({
      day: data.day,
      scanned: data.scanned,
      at: data.at,
      live: data.live,
      locked: true,
      count: data.matches.length,
      free,
      freeDone: done,
      matches: [],
      teaser: [...data.matches]
        .sort((a, b) => (a.fixture.date < b.fixture.date ? -1 : 1))
        .slice(0, 5)
        .map((m) => ({ fixture: m.fixture, home: m.home, away: m.away, comp: m.comp })),
      scores: free ? { [free.fixture.id]: free.rel.score } : {},
    });
  });
}
