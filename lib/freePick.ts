// The free daily safe pick: one match per day (Paris), the same for every free account.
// It is fixed the first time someone asks on a given day and kept in app_settings, so it
// does not move to the next match once its own match has kicked off.
import { phaseOf } from "./phase";
import type { DailyReliability, RelOut } from "./service";
import { accountsEnabled } from "./supabase/env";
import { adminClient } from "./supabase/server";
import { choosePick, type Saved } from "./freePickRule";

const KEY = "free_pick";

let memo: Saved | null = null;

async function load(): Promise<Saved | null> {
  if (!accountsEnabled()) return memo;
  const { data, error } = await adminClient().from("app_settings").select("value").eq("key", KEY).maybeSingle();
  if (error) return memo;
  const v = data?.value as Saved | null | undefined;
  return v && typeof v.day === "string" && v.pick?.fixture?.id ? v : null;
}

async function save(s: Saved) {
  memo = s;
  if (!accountsEnabled()) return;
  await adminClient().from("app_settings").upsert({ key: KEY, value: s, updated_at: new Date().toISOString() });
}

/**
 * Today's free pick, split by phase: `free` while its match has not started, `done` once it
 * has (no other pick until tomorrow).
 */
export async function freePickOfDay(data: DailyReliability, now = Date.now()): Promise<{ free: RelOut | null; done: Omit<RelOut, "rel"> | null }> {
  const saved = await load().catch(() => null);
  const { pick, fresh } = choosePick(saved, data, now);
  if (fresh) await save(fresh).catch((e) => console.error("free pick: save failed", e));
  if (!pick) return { free: null, done: null };
  if (phaseOf(pick.fixture, now) === "upcoming") return { free: pick, done: null };
  const { fixture, home, away, comp } = pick;
  return { free: null, done: { fixture, home, away, comp } };
}
