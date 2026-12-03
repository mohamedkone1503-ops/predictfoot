// Server side of the history: records each analysis of a match still to be played and fills
// in the real score once it is known. Never breaks the request it is called from: without
// the 0005 migration it simply does nothing.
import { after } from "next/server";
import { provider } from "./data";
import { isPlayed, type Prediction } from "./engine";
import { toSettle, type HistRow } from "./history";
import type { Account } from "./account";
import { adminClient } from "./supabase/server";

/** Remember what the model said, for the history and the notifications (after the response). */
export function recordAnalysis(acc: Account, P: Prediction, full: boolean) {
  const f = P.fixture;
  if (!f || P.finished || isPlayed(f)) return;
  const row = {
    user_id: acc.id,
    fixture_id: f.id,
    comp_id: f.compId,
    kickoff: f.date,
    home_id: P.home.id,
    away_id: P.away.id,
    home_name: P.home.name,
    away_name: P.away.name,
    home_crest: P.home.crestUrl ?? null,
    away_crest: P.away.crestUrl ?? null,
    p_home: P.pH,
    p_draw: P.pD,
    p_away: P.pA,
    over25: P.over["2.5"],
    top_score: P.scores[0]?.s ?? "",
    full,
  };
  try {
    after(async () => {
      // A full analysis replaces the earlier numbers; a preview never hides a full one.
      await adminClient().from("analyses").upsert(row, { onConflict: "user_id,fixture_id", ignoreDuplicates: !full });
    });
  } catch {
    // outside a request scope: skip
  }
}

const COLS = "id,created_at,fixture_id,comp_id,kickoff,home_id,away_id,home_name,away_name,home_crest,away_crest,p_home,p_draw,p_away,over25,top_score,full,result_hs,result_as";

/** Fill in the real scores of finished matches; returns the rows that got one. */
export async function settle<T extends HistRow>(rows: T[], now = Date.now()): Promise<T[]> {
  const open = toSettle(rows, now);
  if (!open.length) return [];
  const p = provider();
  const byComp = new Map<string, T[]>();
  for (const r of open) byComp.set(r.comp_id, [...(byComp.get(r.comp_id) ?? []), r]);
  const done: T[] = [];
  await Promise.all(
    [...byComp].map(async ([compId, list]) => {
      const fx = await p.getFixtures(compId).catch(() => []);
      const byId = new Map(fx.map((f) => [f.id, f]));
      for (const r of list) {
        let f = byId.get(r.fixture_id);
        // A club's cup game may not be in that competition's list: look in the club's own matches.
        if (!f) f = (await p.getTeamFixtures(r.home_id).catch(() => [])).find((x) => x.id === r.fixture_id);
        if (f && isPlayed(f)) done.push({ ...r, result_hs: f.hs!, result_as: f.as! });
      }
    }),
  );
  const sb = adminClient();
  await Promise.all(done.map((r) => sb.from("analyses").update({ result_hs: r.result_hs, result_as: r.result_as }).eq("id", r.id)));
  return done;
}

/** A user's analysed matches, newest first, with every known score filled in. */
export async function listHistory(userId: string, limit = 200): Promise<HistRow[]> {
  const { data, error } = await adminClient().from("analyses").select(COLS).eq("user_id", userId).order("kickoff", { ascending: false }).limit(limit);
  if (error) throw error;
  const rows = (data ?? []) as HistRow[];
  const done = new Map((await settle(rows)).map((r) => [r.id, r]));
  return rows.map((r) => done.get(r.id) ?? r);
}
