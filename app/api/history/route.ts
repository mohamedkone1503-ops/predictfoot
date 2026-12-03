import { bad, guard, json } from "@/lib/http";
import { currentAccount } from "@/lib/account";
import { listHistory } from "@/lib/historyStore";
import { histStats, type HistRow } from "@/lib/history";
import { modelRecord } from "@/lib/service";
import { provider } from "@/lib/data";
import { isPlayed } from "@/lib/engine";

/**
 * The user's analysed matches with the real scores, their hit rate on every finished match,
 * and the model's record over the last 30 days on every match of the main competitions.
 */
export async function GET() {
  return guard(async () => {
    const acc = await currentAccount();
    const model = await modelRecord(30).catch(() => null);
    if (acc === undefined) return json({ mode: "local", model });
    if (acc === null) return bad("Connecte-toi pour voir ton historique.", 401);
    let rows: HistRow[] = [];
    try {
      rows = await listHistory(acc.id);
    } catch {
      return json({ mode: "server", rows: [], stats: histStats([]), model, setup: true });
    }
    // Previews stay previews: the pick of an analysis that was not unlocked is not sent.
    const shown = rows.map((r) => (r.full ? r : { ...r, p_home: null, p_draw: null, p_away: null, over25: null, top_score: null }));
    return json({ mode: "server", rows: shown, stats: histStats(rows.filter((r) => r.full)), model });
  });
}

/** Demo mode (no accounts): real scores for the matches kept in the browser. */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const list = Array.isArray(body?.items) ? (body.items as { fixtureId?: unknown; compId?: unknown }[]).slice(0, 80) : null;
  if (!list) return bad("items requis");
  return guard(async () => {
    const p = provider();
    const comps = [...new Set(list.map((x) => String(x.compId ?? "")).filter(Boolean))].slice(0, 20);
    const fx = (await Promise.all(comps.map((c) => p.getFixtures(c).catch(() => [])))).flat();
    const byId = new Map(fx.map((f) => [f.id, f]));
    const scores: Record<string, [number, number]> = {};
    for (const x of list) {
      const f = byId.get(String(x.fixtureId ?? ""));
      if (f && isPlayed(f)) scores[f.id] = [f.hs!, f.as!];
    }
    return json({ scores });
  });
}
