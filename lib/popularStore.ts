// Server side of "most viewed": reads the history table (one row per member and match).
// Shared by every visitor and kept 5 minutes; without accounts it returns an empty list.
import { unstable_cache } from "next/cache";
import { accountsEnabled } from "./supabase/env";
import { adminClient } from "./supabase/server";
import { LIVE_MS } from "./phase";
import { topViewed, type Popular, type ViewRow } from "./popular";

const COLS = "fixture_id,comp_id,kickoff,home_id,away_id,home_name,away_name,home_crest,away_crest";

async function load(now: number): Promise<ViewRow[]> {
  const { data, error } = await adminClient()
    .from("analyses")
    .select(COLS)
    .gt("kickoff", new Date(now - LIVE_MS).toISOString())
    .lt("kickoff", new Date(now + 2 * 864e5).toISOString())
    .limit(10000);
  if (error) throw error;
  return (data ?? []) as ViewRow[];
}

export async function popularMatches(now = Date.now()): Promise<Popular[]> {
  if (!accountsEnabled()) return [];
  const slot = Math.floor(now / 300e3);
  const rows = await unstable_cache(() => load(slot * 300e3), ["popular-v1", String(slot)], { revalidate: 300 })();
  // Cut again at request time: a match that kicked off more than 2 hours ago leaves the list.
  return topViewed(rows, now);
}
