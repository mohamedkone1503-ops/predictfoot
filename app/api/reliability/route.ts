import { guard, json } from "@/lib/http";
import { currentAccount, isPaid } from "@/lib/account";
import { dailyReliability } from "@/lib/service";

/**
 * The safest matches of the day, ranked by the reliability index. Subscribers only: everyone
 * else gets how many matches were ranked and the fixtures in kick-off order (public
 * information), never an index, a ranking, a market or an explanation.
 * Free accounts (signed in, no subscription) also get one safe pick a day: the top match of
 * the ranking that has not kicked off yet, in full. Signed-out visitors get none.
 * `?day=YYYY-MM-DD` picks one of the next days that have matches (tabs on /surs).
 */
export async function GET(req: Request) {
  const want = new URL(req.url).searchParams.get("day");
  const day = want && /^\d{4}-\d{2}-\d{2}$/.test(want) ? want : null;
  return guard(async () => {
    const [data, acc] = await Promise.all([dailyReliability(Date.now(), day), currentAccount()]);
    if (isPaid(acc)) return json({ ...data, locked: false });
    // The free pick is always the one of the default day, whatever tab is open.
    const isDefault = !day || data.day === (await dailyReliability()).day;
    const top = isDefault ? (data.matches[0] ?? null) : null;
    return json({
      day: data.day,
      days: data.days,
      scanned: data.scanned,
      at: data.at,
      live: data.live,
      locked: true,
      count: data.matches.length,
      free: acc && top ? top : null,
      matches: [],
      teaser: [...data.matches]
        .sort((a, b) => (a.fixture.date < b.fixture.date ? -1 : 1))
        .slice(0, 5)
        .map((m) => ({ fixture: m.fixture, home: m.home, away: m.away, comp: m.comp })),
      scores: acc && top ? { [top.fixture.id]: top.rel.score } : {},
    });
  });
}
