// The public record of the picks (table pick_log, migration 0009). Every 30 minutes the
// server freezes the picks of the matches kicking off in the next 24 hours, then marks the
// finished ones right or wrong from the real score. The success rate shown to visitors comes
// only from here: nothing is written after kick-off, changed or deleted (the database refuses).
import { provider } from "./data";
import { isPlayed } from "./engine";
import { phaseOf } from "./phase";
import { reliabilityOf } from "./reliability";
import { stageOf } from "./bracket";
import { loadMatch } from "./service";
import { pickHit, select90, SELECT90, type PickMarket } from "./selection";
import { adminClient } from "./supabase/server";

const parisDay = (t: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date(t));
const AHEAD = 24 * 3600e3;
const MARGIN = 10 * 60e3; // never freeze a pick in the last 10 minutes before kick-off

export type PickRule = "select90" | "sure";

interface LogRow {
  rule: PickRule;
  rule_version: number;
  day: string;
  fixture_id: string;
  comp_id: string;
  kickoff: string;
  home_name: string;
  away_name: string;
  market: PickMarket;
  p: number;
  rel: number | null;
}

/** Freeze the picks of the coming matches. Returns how many new picks were written. */
export async function freezePicks(now = Date.now()): Promise<number> {
  const p = provider();
  const sb = adminClient();
  const comps = await (p.listFeaturedCompetitions ?? p.listCompetitions).call(p);
  const { data: done } = await sb.from("pick_log").select("fixture_id,rule").gte("kickoff", new Date(now).toISOString());
  const has = new Set((done ?? []).map((r) => `${r.rule}:${r.fixture_id}`));
  const rows: LogRow[] = [];
  for (const comp of comps) {
    const loaded = await Promise.all([p.getFixtures(comp.id), p.getTeams(comp.id)]).catch(() => null);
    if (!loaded) continue;
    const [fx, teams] = loaded;
    const byId = Object.fromEntries(teams.map((t) => [t.id, t]));
    for (const f of fx) {
      const t = Date.parse(f.date);
      if (isPlayed(f) || phaseOf(f, now) !== "upcoming" || t < now + MARGIN || t > now + AHEAD) continue;
      if (has.has(`select90:${f.id}`) && has.has(`sure:${f.id}`)) continue;
      const home = byId[f.homeId];
      const away = byId[f.awayId];
      if (!home || !away) continue;
      const rel = reliabilityOf({ home, away, fixture: f, compFixtures: fx, knockout: comp.type === "cup" && !!stageOf(f) });
      if (!rel) continue;
      const base = { day: parisDay(t), fixture_id: f.id, comp_id: comp.id, kickoff: f.date, home_name: home.name, away_name: away.name, rel: rel.score };
      // "Les plus sûrs": the markets shown on the page, exactly as they are.
      if (!has.has(`sure:${f.id}`)) for (const s of rel.picks) rows.push({ ...base, rule: "sure", rule_version: 1, market: s.market as PickMarket, p: s.p });
      // "Sélection 90": the strict rule, from the same numbers as the match analysis.
      if (!has.has(`select90:${f.id}`) && rel.score >= SELECT90.minRel) {
        const m = await loadMatch(home.id, away.id).catch(() => null);
        if (!m || m.P.fixture?.id !== f.id) continue;
        const pick = select90(m.P, rel.score);
        if (pick) rows.push({ ...base, rule: "select90", rule_version: SELECT90.version, market: pick.market, p: pick.p });
      }
    }
  }
  if (!rows.length) return 0;
  const { error, count } = await sb.from("pick_log").upsert(rows, { onConflict: "rule,fixture_id,market", ignoreDuplicates: true, count: "exact" });
  if (error) throw error;
  return count ?? rows.length;
}

/** Mark the finished picks right or wrong. Returns how many were settled. */
export async function settlePicks(now = Date.now()): Promise<number> {
  const sb = adminClient();
  const { data, error } = await sb
    .from("pick_log")
    .select("id,fixture_id,comp_id,market")
    .is("hit", null)
    .lt("kickoff", new Date(now - 105 * 60e3).toISOString())
    .limit(500);
  if (error) throw error;
  const open = data ?? [];
  if (!open.length) return 0;
  const p = provider();
  const byComp = new Map<string, Map<string, { hs: number; as: number }>>();
  for (const compId of new Set(open.map((r) => r.comp_id as string))) {
    const fx = await p.getFixtures(compId).catch(() => []);
    byComp.set(compId, new Map(fx.filter(isPlayed).map((f) => [f.id, { hs: f.hs!, as: f.as! }])));
  }
  let n = 0;
  for (const r of open) {
    const s = byComp.get(r.comp_id)?.get(r.fixture_id);
    if (!s) continue;
    const { error: e } = await sb
      .from("pick_log")
      .update({ result_hs: s.hs, result_as: s.as, hit: pickHit(r.market as PickMarket, s.hs, s.as), settled_at: new Date(now).toISOString() })
      .eq("id", r.id)
      .is("hit", null);
    if (!e) n++;
  }
  return n;
}

export interface PickRecord {
  rule: PickRule;
  days: number;
  hits: number;
  total: number;
  pct: number | null;
  pending: number;
  since: string | null;
  picks: { day: string; kickoff: string; created_at: string; home: string; away: string; market: string | null; p: number | null; score: string | null; hit: boolean | null }[];
  /** Set by the API: the markets of picks still to be played are hidden (not a subscriber). */
  locked?: boolean;
}

/** The public record of one rule over the last `days` days (every pick, right or wrong). */
export async function pickRecord(rule: PickRule, days = 30, now = Date.now()): Promise<PickRecord> {
  const from = parisDay(now - days * 864e5);
  const { data, error } = await adminClient()
    .from("pick_log")
    .select("day,kickoff,created_at,home_name,away_name,market,p,result_hs,result_as,hit")
    .eq("rule", rule)
    .gte("day", from)
    .order("kickoff", { ascending: false })
    .limit(1000);
  if (error) throw error;
  const rows = data ?? [];
  const settled = rows.filter((r) => r.hit != null);
  const hits = settled.filter((r) => r.hit).length;
  const { data: first } = await adminClient().from("pick_log").select("day").eq("rule", rule).order("day").limit(1);
  return {
    rule,
    days,
    hits,
    total: settled.length,
    pct: settled.length ? Math.round((hits / settled.length) * 1000) / 10 : null,
    pending: rows.length - settled.length,
    since: (first?.[0]?.day as string) ?? null,
    picks: rows.map((r) => ({
      day: r.day,
      kickoff: r.kickoff,
      created_at: r.created_at,
      home: r.home_name,
      away: r.away_name,
      market: r.market,
      p: r.p,
      score: r.result_hs != null ? `${r.result_hs}-${r.result_as}` : null,
      hit: r.hit,
    })),
  };
}
