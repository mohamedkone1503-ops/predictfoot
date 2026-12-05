import { guard, json } from "@/lib/http";
import { currentAccount, isPaid } from "@/lib/account";
import { dailyReliability } from "@/lib/service";

/**
 * The safest matches of the day, ranked by the reliability index. Subscribers only: everyone
 * else gets how many matches were ranked and the fixtures in kick-off order (public
 * information), never an index, a ranking, a market or an explanation.
 * Free accounts (signed in, no subscription) also get one safe pick a day: the top match of
 * the ranking that has not kicked off yet, in full. Signed-out visitors get none.
 */
export async function GET() {
  return guard(async () => {
    const [data, acc] = await Promise.all([dailyReliability(), currentAccount()]);
    if (isPaid(acc)) return json({ ...data, locked: false });
    return json({
      day: data.day,
      scanned: data.scanned,
      at: data.at,
      live: data.live,
      locked: true,
      count: data.matches.length,
      free: acc && data.matches[0] ? data.matches[0] : null,
      matches: [],
      teaser: [...data.matches]
        .sort((a, b) => (a.fixture.date < b.fixture.date ? -1 : 1))
        .slice(0, 5)
        .map((m) => ({ fixture: m.fixture, home: m.home, away: m.away, comp: m.comp })),
      scores: acc && data.matches[0] ? { [data.matches[0].fixture.id]: data.matches[0].rel.score } : {},
    });
  });
}
