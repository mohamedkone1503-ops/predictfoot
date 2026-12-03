// The public record of our value bets: every bet published is saved before kick-off with
// the price of that moment, then settled on the real result. Nothing is ever removed, so
// the record shows the losses too. Without the 0006 migration it simply does nothing.
import { unstable_cache } from "next/cache";
import { provider } from "./data";
import { outcomeOf, recordOf, type Level, type Outcome } from "./value";
import type { ValueOut } from "./service";
import { adminClient } from "./supabase/server";
import { accountsEnabled } from "./supabase/env";

export interface ValueRow {
  id: number;
  day: string;
  fixture_id: string;
  af_fixture: number;
  comp_id: string;
  kickoff: string;
  home_name: string;
  away_name: string;
  market: string;
  odds: number;
  book: string | null;
  model_p: number;
  value: number;
  stake: number;
  level: Level;
  result: Outcome | null;
  result_hs: number | null;
  result_as: number | null;
}

const parisDay = (t: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date(t));

/** Saves the bets not saved yet, at today's price; the first price seen is the one that counts. */
export async function recordValueBets(bets: ValueOut[], now = Date.now()) {
  if (!accountsEnabled()) return 0;
  const rows = bets
    .filter((b) => b.af > 0 && Date.parse(b.fixture.date) > now)
    .map((b) => ({
      day: parisDay(Date.parse(b.fixture.date)),
      fixture_id: b.fixture.id,
      af_fixture: b.af,
      comp_id: b.comp.id,
      kickoff: b.fixture.date,
      home_name: b.home.name,
      away_name: b.away.name,
      market: b.market,
      odds: b.quote.avg,
      book: b.quote.book,
      model_p: +b.p.toFixed(4),
      value: +b.value.toFixed(4),
      stake: b.stake,
      level: b.level,
    }));
  if (!rows.length) return 0;
  const { error } = await adminClient().from("value_bets").upsert(rows, { onConflict: "fixture_id,market", ignoreDuplicates: true });
  return error ? 0 : rows.length;
}

/** Settles the bets whose match is over (score after 90 minutes, goalscorers for scorer bets). */
export async function settleValueBets(now = Date.now()) {
  if (!accountsEnabled()) return 0;
  const p = provider();
  if (!p.getResults) return 0;
  const sb = adminClient();
  const { data, error } = await sb
    .from("value_bets")
    .select("id,af_fixture,market")
    .is("result", null)
    .lte("kickoff", new Date(now - 110 * 60e3).toISOString())
    .gte("kickoff", new Date(now - 10 * 864e5).toISOString())
    .limit(300);
  if (error || !data?.length) return 0;
  const ids = [...new Set(data.map((r) => Number(r.af_fixture)))];
  const res = new Map((await p.getResults(ids).catch(() => [])).map((r) => [r.id, r]));
  let n = 0;
  await Promise.all(
    data.map(async (r) => {
      const m = res.get(Number(r.af_fixture));
      if (!m) return;
      const result = m.void ? "void" : outcomeOf(r.market, m.hs!, m.as!, m.scorers);
      if (!result) return;
      await sb.from("value_bets").update({ result, result_hs: m.hs, result_as: m.as, settled_at: new Date(now).toISOString() }).eq("id", r.id);
      n++;
    }),
  );
  return n;
}

export interface ValueRecord {
  ready: boolean;
  since: string | null;
  stats: ReturnType<typeof recordOf>;
  last: ValueRow[];
}

/** The record of every value bet ever published, refreshed every 30 minutes. */
export function valueRecord(): Promise<ValueRecord> {
  return unstable_cache(readRecord, ["value-record-v1"], { revalidate: 1800 })();
}

async function readRecord(): Promise<ValueRecord> {
  const none: ValueRecord = { ready: false, since: null, stats: recordOf([]), last: [] };
  if (!accountsEnabled()) return none;
  const { data, error } = await adminClient()
    .from("value_bets")
    .select("id,day,fixture_id,af_fixture,comp_id,kickoff,home_name,away_name,market,odds,book,model_p,value,stake,level,result,result_hs,result_as")
    .order("kickoff", { ascending: false })
    .limit(5000);
  if (error) return none;
  const rows = ((data ?? []) as ValueRow[]).map((r) => ({ ...r, odds: Number(r.odds), stake: Number(r.stake), value: Number(r.value), model_p: Number(r.model_p) }));
  return {
    ready: true,
    since: rows.length ? rows[rows.length - 1].day : null,
    stats: recordOf(rows),
    last: rows.filter((r) => r.result).slice(0, 30),
  };
}
