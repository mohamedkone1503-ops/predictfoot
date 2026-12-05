"use client";
// Value bets on the client: one shared download of /api/value, kept fresh, the badge
// shown on match lists, the market names and the card of one value bet.
import { useEffect, useState } from "react";
import Link from "next/link";
import { useApp } from "./App";
import { FRESH_MS, keepFresh, notStarted } from "./fresh";
import { CompBadge, Crest } from "./Crest";
import { compLabel, fmtDate, fmtTime } from "./format";
import { LOCALE_TAG, pct, type Locale } from "@/lib/locale";
import type { ValueOut } from "@/lib/service";
import type { Level } from "@/lib/value";
import type { Competition, Fixture, Team } from "@/lib/types";

export type LockedBet = { key: string; fixture: Fixture; home: Team; away: Team; comp: Competition; level: Level; locked: true };
export type AnyBet = ValueOut | LockedBet;
export interface ValueData {
  odds: boolean;
  scanned: number;
  priced: number;
  bets: AnyBet[];
  locked: boolean;
  free: string | null;
  sample?: boolean;
  at: string;
}
export const isLocked = (b: AnyBet): b is LockedBet => "locked" in b && b.locked === true;

let shared: { who: string; at: number; p: Promise<ValueData | null> } | null = null;
function loadValue(who: string): Promise<ValueData | null> {
  if (!shared || shared.who !== who || Date.now() - shared.at > FRESH_MS) {
    shared = { who, at: Date.now(), p: fetch("/api/value", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null) };
  }
  return shared.p;
}
/** The value bets of the next 36 hours, shared by the page and kept fresh; a bet leaves at kick-off. */
export function useValueData(): ValueData | null | undefined {
  const app = useApp();
  const who = `${app.user?.email ?? "-"}:${app.plan}`;
  const [data, setData] = useState<ValueData | null | undefined>(undefined);
  useEffect(() => {
    if (!app.ready) return;
    let live = true;
    const stop = keepFresh(() => loadValue(who).then((d) => live && setData(d && { ...d, bets: d.bets.filter((b) => notStarted(b.fixture)) })));
    return () => { live = false; stop(); };
  }, [who, app.ready]);
  return data;
}

/** The strongest value of each match, by fixture id (for the badges on match lists). */
export function useValueBadges(): Record<string, AnyBet> {
  const d = useValueData();
  const out: Record<string, AnyBet> = {};
  for (const b of d?.bets ?? []) {
    const cur = out[b.fixture.id];
    if (!cur || (!isLocked(b) && (isLocked(cur) || b.value > cur.value))) out[b.fixture.id] = b;
  }
  return out;
}

export const LEVEL_ICON: Record<Level, string> = { strong: "🔥", good: "💎", light: "👍" };

/** "Value +12%" badge, in the colour of its strength; a lock when the user can't see the number. */
export function ValueBadge({ bet, simple }: { bet: AnyBet | undefined; simple?: boolean }) {
  const { t } = useApp();
  if (!bet) return null;
  const label = isLocked(bet) ? `${t("vb_locked")} 🔒` : simple ? simpleLabel(t, bet.level) : `Value +${pct(bet.value)}%`;
  return <span className={`vbadge ${bet.level}`} title={t("vb_title")}>{simple || isLocked(bet) ? "" : `${LEVEL_ICON[bet.level]} `}{label}</span>;
}

export const simpleLabel = (t: (k: string) => string, l: Level) => t(l === "strong" ? "vb_great" : l === "good" ? "vb_good" : "vb_ok");

/** "PSG win", "Over 2.5 goals", "Mbappé to score". */
export function marketName(t: (k: string, v?: Record<string, string | number>) => string, market: string, home: string, away: string) {
  if (market.startsWith("sc:")) return t("vb_m_sc", { p: market.slice(3) });
  return t(`vb_m_${market}`, { h: home, a: away });
}

export const odds2 = (l: Locale, x: number) => x.toLocaleString(LOCALE_TAG[l], { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Advised stake in the user's money, when they entered their bankroll. */
export function useBankroll(): [number | null, (n: number | null) => void] {
  const [b, setB] = useState<number | null>(null);
  useEffect(() => {
    try { const v = Number(localStorage.getItem("pf_bankroll")); if (v > 0) setB(v); } catch { /* ignore */ }
  }, []);
  return [b, (n) => { setB(n); try { if (n) localStorage.setItem("pf_bankroll", String(n)); else localStorage.removeItem("pf_bankroll"); } catch { /* ignore */ } }];
}

/** One value bet: the market, the price against our fair price, the value and the stake. */
export function ValueCard({ bet, simple, bankroll, rank }: { bet: ValueOut; simple: boolean; bankroll: number | null; rank?: number }) {
  const { t, locale } = useApp();
  const m = marketName(t, bet.market, bet.home.name, bet.away.name);
  const href = `/app?a=${encodeURIComponent(bet.home.id)}&b=${encodeURIComponent(bet.away.id)}`;
  const confKey = bet.conf >= 1 ? "vb_conf1" : bet.conf >= 0.75 ? "vb_conf075" : "vb_conf05";
  const amount = bankroll ? Math.round((bankroll * bet.stake) / 50) * 50 : null;
  return (
    <article className={`vcard ${bet.level}`}>
      <div className="vhead">
        {rank != null && <span className="vrank num">#{rank}</span>}
        <span className="vteams">
          <Crest team={bet.home} size={18} />
          <b>{bet.home.name}</b>
          <span className="vsx">vs</span>
          <b>{bet.away.name}</b>
          <Crest team={bet.away} size={18} />
        </span>
        <ValueBadge bet={bet} simple={simple} />
      </div>
      <div className="vmeta faint">
        <CompBadge comp={bet.comp} size={14} /> {compLabel(locale, bet.comp)} · {fmtDate(locale, bet.fixture.date, { weekday: "short", day: "numeric", month: "short" })} {fmtTime(locale, bet.fixture.date)}
      </div>
      <div className="vpick">
        <span className="vmarket">{m}</span>
        <span className="vodds num">@ {odds2(locale, bet.quote.avg)}</span>
      </div>
      {simple ? (
        <p className="vwhy">{t("vb_simpleWhy")} <b>{t("vb_stake")} : {amount ? money(locale, amount) : t("vb_stakeOf", { s: fmtStake(locale, bet.stake) })}</b></p>
      ) : (
        <div className="vgrid num">
          <div><small>{t("vb_model")}</small><b>{pct(bet.p)}%</b></div>
          <div><small>{t("vb_fair")}</small><b>{odds2(locale, bet.fair)}</b></div>
          <div><small>{t("vb_market")}</small><b>{odds2(locale, bet.quote.avg)}</b></div>
          <div className="hl"><small>Value</small><b>+{pct(bet.value)}%</b></div>
          <div><small>{t("vb_best")}</small><b>{odds2(locale, bet.quote.best)}</b><em>{t("vb_at", { b: bet.quote.book })}</em></div>
          <div><small>{t("vb_stake")}</small><b>{fmtStake(locale, bet.stake)}%</b>{amount ? <em>{t("vb_stakeAmt", { m: money(locale, amount) })}</em> : <em>{t("vb_conf")} {t(confKey)}</em>}</div>
        </div>
      )}
      <div className="vfoot">
        {!simple && <span className="faint">{t("vb_books", { n: bet.quote.n })}</span>}
        <Link href={href} className="linkbtn">{t("vb_open")} →</Link>
      </div>
    </article>
  );
}

const fmtStake = (l: Locale, s: number) => (s * 100).toLocaleString(LOCALE_TAG[l], { maximumFractionDigits: 1 });
const money = (l: Locale, n: number) => `${n.toLocaleString(LOCALE_TAG[l])}`;

/** The locked teaser of a value bet the user can't see: the match and the strength only. */
export function LockedRow({ bet }: { bet: LockedBet }) {
  const { locale } = useApp();
  return (
    <div className={`vcard locked ${bet.level}`} aria-hidden="true">
      <div className="vhead">
        <span className="vteams"><Crest team={bet.home} size={18} /><b>{bet.home.name}</b><span className="vsx">vs</span><b>{bet.away.name}</b><Crest team={bet.away} size={18} /></span>
        <ValueBadge bet={bet} />
      </div>
      <div className="vmeta faint"><CompBadge comp={bet.comp} size={14} /> {compLabel(locale, bet.comp)} · {fmtTime(locale, bet.fixture.date)}</div>
      <div className="vpick blurred"><span className="vmarket">██████ ████</span><span className="vodds num">@ █,██</span></div>
    </div>
  );
}

/** Home page card: how many value bets today, the best one (subscribers), and the way in. */
export function ValueTeaser() {
  const { t, locale } = useApp();
  const data = useValueData();
  if (data === undefined) return null;
  const top = data?.bets.find((b): b is ValueOut => !isLocked(b));
  const n = data?.bets.length ?? 0;
  return (
    <Link href="/value" className="card vteaser">
      <div className="vt-head">
        <h2 className="sec-title" style={{ margin: 0 }}>{t("vb_cardTitle")} <span className="pill new">{t("new")}</span></h2>
        <span className="vt-n num">{n}</span>
      </div>
      <p className="muted" style={{ margin: "4px 0 10px", fontSize: 13 }}>{n ? t("vb_cardSub", { n }) : data && !data.odds ? t("vb_cardNoOdds") : t("vb_cardNone")}</p>
      {top && (
        <div className={`vt-top ${top.level}`}>
          <span className="vteams"><Crest team={top.home} size={16} />{top.home.name} – {top.away.name}<Crest team={top.away} size={16} /></span>
          <span className="vt-pick"><b>{marketName(t, top.market, top.home.name, top.away.name)}</b> <span className="num">@ {odds2(locale, top.quote.avg)}</span> <ValueBadge bet={top} /></span>
        </div>
      )}
      <span className="btn primary sm" style={{ marginTop: 10 }}>💎 {t("vb_cardCta")} →</span>
    </Link>
  );
}

/** The value bets of one analysed match (Result page). */
export function MatchValue({ fixtureId, kickoff }: { fixtureId: string | null; kickoff: string | null }) {
  const app = useApp();
  const { t } = app;
  const data = useValueData();
  const [bankroll] = useBankroll();
  if (!fixtureId || !kickoff || Date.parse(kickoff) <= Date.now() || data === undefined) return null;
  const mine = (data?.bets ?? []).filter((b) => b.fixture.id === fixtureId);
  const soon = Date.parse(kickoff) - Date.now() < 36 * 3600e3;
  const open = mine.filter((b): b is ValueOut => !isLocked(b));
  return (
    <section className="card">
      <h2 className="sec-title">{t("vb_match")} <span className="pill new">{t("new")}</span></h2>
      {!data?.odds || !soon ? (
        <p className="muted">{data?.odds === false && soon ? t("vb_noOdds") : t("vb_matchLater")}</p>
      ) : !mine.length ? (
        <p className="muted">{t("vb_matchNone")}</p>
      ) : (
        <div className="vlist">
          {open.map((b) => <ValueCard key={b.key} bet={b} simple={false} bankroll={bankroll} />)}
          {mine.length > open.length && (
            <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
              <span className="muted">🔒 {t("vb_matchLocked")}</span>
              <button className="btn primary sm" onClick={() => app.openModal({ kind: "plans" })}>🔓 {t("vb_unlock")}</button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
