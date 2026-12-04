// Phone notifications (Web Push, free: no SMS or e-mail provider). The keys are created by
// the app itself on first use and kept in the database (app_secrets), so there is nothing to
// configure. Supabase calls /api/push/run every 15 minutes (pg_cron, see migration 0005).
import webpush from "web-push";
import { adminClient } from "./supabase/server";
import { settle } from "./historyStore";
import { dailyValue, dailyWatch } from "./service";
import { recordValueBets, settleValueBets } from "./valueStore";
import { VALUE } from "./value";
import { translate, isLocale, type Locale } from "./i18n";
import type { HistRow } from "./history";

type Secrets = { publicKey: string; privateKey: string; cronToken: string | null };
let secrets: Secrets | null = null;

/** The notification keys, created once and stored in the database. */
export async function pushSecrets(): Promise<Secrets> {
  if (secrets) return secrets;
  const sb = adminClient();
  const read = async () => {
    const { data, error } = await sb.from("app_secrets").select("name,value").in("name", ["vapid_public", "vapid_private", "cron_token"]);
    if (error) throw error;
    return Object.fromEntries((data ?? []).map((r) => [r.name, r.value as string]));
  };
  let s = await read();
  if (!s.vapid_public || !s.vapid_private) {
    const k = webpush.generateVAPIDKeys();
    // Two servers starting together: the first insert wins and both read it back.
    await sb.from("app_secrets").upsert(
      [
        { name: "vapid_public", value: k.publicKey },
        { name: "vapid_private", value: k.privateKey },
      ],
      { onConflict: "name", ignoreDuplicates: true },
    );
    s = await read();
  }
  secrets = { publicKey: s.vapid_public, privateKey: s.vapid_private, cronToken: s.cron_token ?? null };
  return secrets;
}

export interface PushMessage {
  title: string;
  body: string;
  url: string;
  tag: string;
}

type Sub = { endpoint: string; user_id: string; p256dh: string; auth: string; locale: string | null };

/** Sends to every device of the users; forgets devices that unsubscribed. Returns users reached. */
export async function sendToUsers(userIds: string[], make: (locale: Locale) => PushMessage): Promise<Set<string>> {
  const reached = new Set<string>();
  if (!userIds.length) return reached;
  const sb = adminClient();
  const { publicKey, privateKey } = await pushSecrets();
  const { data } = await sb.from("push_subscriptions").select("endpoint,user_id,p256dh,auth,locale").in("user_id", userIds);
  const gone: string[] = [];
  await Promise.all(
    ((data ?? []) as Sub[]).map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(make(isLocale(s.locale) ? s.locale : "fr")), {
          vapidDetails: { subject: "https://predictfoot-six.vercel.app", publicKey, privateKey },
          TTL: 6 * 3600,
          urgency: "normal",
        });
        reached.add(s.user_id);
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) gone.push(s.endpoint);
      }
    }),
  );
  if (gone.length) await sb.from("push_subscriptions").delete().in("endpoint", gone);
  return reached;
}

const parisHour = (now: number) => Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", hour: "2-digit", hourCycle: "h23" }).format(new Date(now)));
const parisDay = (now: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date(now));

type Prefs = { id: string; notif_daily: boolean; notif_kickoff: boolean; notif_results: boolean; notif_max: number; notif_daily_on: string | null; notif_value?: boolean };

/** Users with at least one device, and their preferences. */
async function subscribers(): Promise<Map<string, Prefs>> {
  const sb = adminClient();
  const { data: subs } = await sb.from("push_subscriptions").select("user_id");
  const ids = [...new Set((subs ?? []).map((s) => s.user_id as string))];
  if (!ids.length) return new Map();
  const cols = "id,notif_daily,notif_kickoff,notif_results,notif_max,notif_daily_on";
  let { data, error } = await sb.from("profiles").select(`${cols},notif_value`).in("id", ids);
  // Before the 0006 migration there is no notif_value column yet.
  if (error) ({ data } = (await sb.from("profiles").select(cols).in("id", ids)) as unknown as { data: typeof data });
  return new Map(((data ?? []) as Prefs[]).filter((p) => p.notif_max > 0).map((p) => [p.id, p]));
}

/** One notification counted against the user's daily maximum; false once it is reached. */
async function take(userId: string): Promise<boolean> {
  const { data } = await adminClient().rpc("take_notif", { p_user: userId });
  return data === true;
}

const ROW = "id,user_id,fixture_id,comp_id,kickoff,home_id,away_id,home_name,away_name,result_hs,result_as";
type Row = Pick<HistRow, "id" | "fixture_id" | "comp_id" | "kickoff" | "home_id" | "away_id" | "home_name" | "away_name" | "result_hs" | "result_as"> & { user_id: string };

const group = (rows: Row[]) => {
  const m = new Map<string, Row[]>();
  for (const r of rows) m.set(r.user_id, [...(m.get(r.user_id) ?? []), r]);
  return m;
};

/**
 * Everything due now: kick-off reminders, results of analysed matches, and the daily
 * "matches to watch" once a day. Several of a kind go out as one notification.
 */
export async function dispatch(now = Date.now()) {
  const sb = adminClient();
  const out = { kickoff: 0, results: 0, settled: 0, daily: 0, value: 0, valueSaved: 0, valueSettled: 0, quiet: false };

  // Fill in finished scores first (even at night) so the history is up to date.
  const { data: open } = await sb
    .from("analyses")
    .select(ROW)
    .is("result_hs", null)
    .gte("kickoff", new Date(now - 3 * 864e5).toISOString())
    .lte("kickoff", new Date(now - 110 * 60e3).toISOString())
    .limit(500);
  out.settled = (await settle((open ?? []) as unknown as HistRow[], now)).length;

  // Value bets: save the new ones before kick-off and settle the finished ones (public record).
  const value = await dailyValue(now).catch(() => null);
  if (value) out.valueSaved = await recordValueBets(value.bets, now).catch(() => 0);
  out.valueSettled = await settleValueBets(now).catch(() => 0);

  const hour = parisHour(now);
  if (hour < 8 || hour >= 22) {
    out.quiet = true;
    return out;
  }
  const prefs = await subscribers();
  if (!prefs.size) return out;
  const users = [...prefs.keys()];

  // 1. A match the user analysed starts within the hour.
  const { data: soon } = await sb
    .from("analyses")
    .select(ROW)
    .in("user_id", users)
    .eq("kickoff_notified", false)
    .gte("kickoff", new Date(now).toISOString())
    .lte("kickoff", new Date(now + 70 * 60e3).toISOString());
  const soonRows = (soon ?? []) as Row[];
  if (soonRows.length) await sb.from("analyses").update({ kickoff_notified: true }).in("id", soonRows.map((r) => r.id));
  for (const [uid, list] of group(soonRows)) {
    if (!prefs.get(uid)?.notif_kickoff || !(await take(uid))) continue;
    const first = list.sort((a, b) => (a.kickoff < b.kickoff ? -1 : 1))[0];
    const min = Math.max(1, Math.round((Date.parse(first.kickoff) - now) / 60e3));
    const sent = await sendToUsers([uid], (l) => ({
      title: translate(l, "pn_kickTitle"),
      body: list.length === 1 ? translate(l, "pn_kickOne", { h: first.home_name, a: first.away_name, m: min }) : translate(l, "pn_kickMany", { n: list.length, h: first.home_name, a: first.away_name }),
      url: `/app?a=${encodeURIComponent(first.home_id)}&b=${encodeURIComponent(first.away_id)}`,
      tag: `kick-${first.fixture_id}`,
    }));
    out.kickoff += sent.size;
  }

  // 2. The real score of an analysed match is known.
  const { data: done } = await sb
    .from("analyses")
    .select(ROW)
    .in("user_id", users)
    .eq("result_notified", false)
    .not("result_hs", "is", null)
    .gte("kickoff", new Date(now - 3 * 864e5).toISOString());
  const doneRows = (done ?? []) as Row[];
  if (doneRows.length) await sb.from("analyses").update({ result_notified: true }).in("id", doneRows.map((r) => r.id));
  for (const [uid, list] of group(doneRows)) {
    if (!prefs.get(uid)?.notif_results || !(await take(uid))) continue;
    const r = list[0];
    const sent = await sendToUsers([uid], (l) => ({
      title: translate(l, "pn_resTitle"),
      body: list.length === 1 ? translate(l, "pn_resOne", { h: r.home_name, a: r.away_name, s: `${r.result_hs}-${r.result_as}` }) : translate(l, "pn_resMany", { n: list.length }),
      url: "/history",
      tag: `res-${r.fixture_id}`,
    }));
    out.results += sent.size;
  }

  // 3. Once a day from 9am (Paris): the matches to watch are ready.
  const today = parisDay(now);
  const due = users.filter((u) => prefs.get(u)!.notif_daily && prefs.get(u)!.notif_daily_on !== today);
  if (hour >= 9 && due.length) {
    const w = await dailyWatch(now).catch(() => null);
    const coming = w ? w.matches.filter((x) => !x.live) : [];
    if (w && w.day === today && coming.length) {
      await sb.from("profiles").update({ notif_daily_on: today }).in("id", due);
      const ok: string[] = [];
      for (const u of due) if (await take(u)) ok.push(u);
      const m = coming[0];
      const sent = await sendToUsers(ok, (l) => ({
        title: translate(l, "pn_dayTitle", { n: coming.length }),
        body: translate(l, "pn_dayBody", { h: m.home.name, a: m.away.name }),
        url: "/app",
        tag: `day-${today}`,
      }));
      out.daily = sent.size;
    }
  }
  // 4. A big value appears on a match the user follows (analysed, not started yet).
  const big = (value?.bets ?? []).filter((b) => b.value >= VALUE.strong && Date.parse(b.fixture.date) > now);
  if (big.length) {
    const ids = [...new Set(big.map((b) => b.fixture.id))];
    const { data: follow, error } = await sb
      .from("analyses")
      .select(ROW)
      .in("user_id", users)
      .in("fixture_id", ids)
      .eq("value_notified", false);
    const rows = error ? [] : ((follow ?? []) as Row[]);
    if (rows.length) await sb.from("analyses").update({ value_notified: true }).in("id", rows.map((r) => r.id));
    for (const [uid, list] of group(rows)) {
      if (prefs.get(uid)?.notif_value === false || !(await take(uid))) continue;
      const r = list[0];
      const sent = await sendToUsers([uid], (l) => ({
        title: translate(l, "pn_valTitle"),
        body: translate(l, "pn_valBody", { h: r.home_name, a: r.away_name }),
        url: "/value",
        tag: `val-${r.fixture_id}`,
      }));
      out.value += sent.size;
    }
  }
  return out;
}
