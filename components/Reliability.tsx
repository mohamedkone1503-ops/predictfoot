"use client";
// Reliability index on the client: one shared download of /api/reliability, kept fresh,
// the badge on match lists, the explanation sentence, the card of one match and the
// block shown in the analysis. Subscribers only: everyone else sees a lock.
import { useEffect, useState } from "react";
import Link from "next/link";
import { useApp } from "./App";
import { CompBadge, Crest } from "./Crest";
import { compLabel, fmtTime } from "./format";
import { Icon } from "./icons";
import { pct } from "@/lib/locale";
import type { Prediction } from "@/lib/engine";
import type { RelOut } from "@/lib/service";
import type { Criteria, RelLevel, Reliability, SolidPick } from "@/lib/reliability";
import { levelOfScore } from "@/lib/reliability";
import { phaseOf } from "@/lib/phase";
import { FRESH_MS, keepFresh } from "./fresh";
import type { Competition, Fixture, Team } from "@/lib/types";

type T = (k: string, v?: Record<string, string | number>) => string;
export type RelTeaser = { fixture: Fixture; home: Team; away: Team; comp: Competition };
export interface RelData {
  day: string | null;
  scanned: number;
  matches: RelOut[];
  scores: Record<string, number>;
  /** Matches in progress: out of the ranking. */
  live?: RelTeaser[];
  locked: boolean;
  count?: number;
  /** Free accounts: the one safe pick of the day, in full (null for signed-out visitors). */
  free?: RelOut | null;
  /** Free accounts: today's offered match once it has kicked off (no other pick before tomorrow). */
  freeDone?: RelTeaser | null;
  teaser?: RelTeaser[];
  at: string;
}

// Kept 5 minutes, then downloaded again: on a new visit to a page, when the app comes back
// to the screen, and every 5 minutes while it stays open, so started matches drop out.
let shared: { who: string; at: number; p: Promise<RelData | null> } | null = null;
function loadRel(who: string): Promise<RelData | null> {
  if (!shared || shared.who !== who || Date.now() - shared.at > FRESH_MS) {
    shared = { who, at: Date.now(), p: fetch("/api/reliability", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null) };
  }
  return shared.p;
}

/** Drops what kicked off since the server answered (the page may have stayed open). */
function current(d: RelData | null): RelData | null {
  if (!d) return d;
  const now = Date.now();
  const up = (f: Fixture) => phaseOf(f, now) === "upcoming";
  const started = [...d.matches, ...(d.teaser ?? []), ...(d.free ? [d.free] : [])].filter((m) => phaseOf(m.fixture, now) === "live");
  const live = [...(d.live ?? []), ...started.map(({ fixture, home, away, comp }) => ({ fixture, home, away, comp }))]
    .filter((m, i, a) => phaseOf(m.fixture, now) === "live" && a.findIndex((x) => x.fixture.id === m.fixture.id) === i);
  const scores = { ...d.scores };
  for (const m of [...d.matches, ...live]) if (!up(m.fixture)) delete scores[m.fixture.id];
  return {
    ...d,
    matches: d.matches.filter((m) => up(m.fixture)),
    teaser: d.teaser?.filter((m) => up(m.fixture)),
    free: d.free && up(d.free.fixture) ? d.free : null,
    freeDone: d.free && !up(d.free.fixture) ? { fixture: d.free.fixture, home: d.free.home, away: d.free.away, comp: d.free.comp } : d.freeDone ?? null,
    live,
    scores,
  };
}

/** The safest matches of the day, shared by every component of the page and kept fresh. */
export function useRelData(): RelData | null | undefined {
  const app = useApp();
  const who = `${app.user?.email ?? "-"}:${app.plan}`;
  const [data, setData] = useState<RelData | null | undefined>(undefined);
  useEffect(() => {
    if (!app.ready) return;
    let alive = true;
    const stop = keepFresh(() => loadRel(who).then((d) => alive && setData(current(d))));
    return () => { alive = false; stop(); };
  }, [who, app.ready]);
  return data;
}

/** Index of every match of the coming week, by fixture id (empty without a subscription). */
export function useRelScores(): Record<string, number> {
  return useRelData()?.scores ?? {};
}

export const REL_ICON: Record<RelLevel, string> = { top: "🛡️", solid: "🛡️", medium: "⚖️", fragile: "⚠️" };

/** "🛡️ 82" badge, in the colour of its level. */
export function RelBadge({ score, big }: { score: number | undefined; big?: boolean }) {
  const { t } = useApp();
  if (score == null) return null;
  const level = levelOfScore(score);
  return (
    <span className={`rbadge ${level}${big ? " big" : ""}`} title={`${t("rel_index")} : ${t(`rel_l_${level}`)}`}>
      {REL_ICON[level]} <b className="num">{score}</b>{big && <small>/100</small>}
    </span>
  );
}

/** The market name: "Arsenal win", "Arsenal or draw", "Over 1.5 goals"... */
export function relMarket(t: T, m: SolidPick["market"], home: string, away: string) {
  if (m === "1X") return t("rel_m_1X", { h: home });
  if (m === "X2") return t("rel_m_X2", { a: away });
  return t(`vb_m_${m}`, { h: home, a: away });
}

/**
 * One or two sentences that say why the index is what it is: the strongest criteria, then
 * the main doubt. Built only from the numbers, never from an AI.
 */
export function relSentence(t: T, r: Reliability, home: string, away: string): string {
  const fav = r.fav === 0 ? home : r.fav === 2 ? away : null;
  const parts = r.strong.slice(0, 2).map((k) =>
    k === "data" ? t("rel_s_data", { n: Math.min(...r.games) })
    : k === "coherence" ? (fav ? t("rel_s_coherenceFav", { t: fav }) : t("rel_s_coherence"))
    : t(`rel_s_${k}`),
  );
  const head = parts.length === 2 ? t("rel_s_join", { a: parts[0], b: parts[1] }) : parts.length === 1 ? parts[0] : t(`rel_s_weak_${r.level}`);
  const risk = r.risks[0] ? ` ${t("rel_s_but")} ${t(`rel_r_${r.risks[0]}`)}.` : "";
  return `${cap(head)}.${risk}`;
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const CRIT: (keyof Criteria)[] = ["data", "stability", "coherence", "sharpness", "risks"];

/** The five criteria as small bars. */
export function RelCriteria({ c }: { c: Criteria }) {
  const { t } = useApp();
  return (
    <div className="rcrit">
      {CRIT.map((k) => (
        <div key={k} className="rc">
          <span>{t(`rel_c_${k}`)}</span>
          <div className="rbar"><i style={{ width: `${Math.round(c[k] * 100)}%` }} className={c[k] >= 0.66 ? "hi" : c[k] >= 0.4 ? "mid" : "lo"} /></div>
        </div>
      ))}
    </div>
  );
}

/** One match of the ranking: index, solid markets, the sentence, the criteria, the doubts. */
export function RelCard({ m, rank }: { m: RelOut; rank: number }) {
  const { t, locale } = useApp();
  const { rel } = m;
  const href = `/app?a=${encodeURIComponent(m.home.id)}&b=${encodeURIComponent(m.away.id)}`;
  return (
    <article className={`rcard ${rel.level}`}>
      <div className="rc-head">
        <span className="vrank num">#{rank}</span>
        <span className="vteams">
          <Crest team={m.home} size={18} /><b>{m.home.name}</b><span className="vsx">vs</span><b>{m.away.name}</b><Crest team={m.away} size={18} />
        </span>
        <RelGauge score={rel.score} />
      </div>
      <div className="vmeta faint">
        <CompBadge comp={m.comp} size={14} /> {compLabel(locale, m.comp)} · {fmtTime(locale, m.fixture.date)} · <span className={`rlvl ${rel.level}`}>{t(`rel_l_${rel.level}`)}</span>
      </div>
      {rel.picks.length ? (
        <div className="rpicks">
          {rel.picks.map((p) => (
            <div key={p.market} className="rpick">
              <span className="vmarket">{relMarket(t, p.market, m.home.name, m.away.name)}</span>
              <span className="rp-n num"><b>{pct(p.p)}%</b>{p.seen != null && <small>{t("rel_seen", { s: pct(p.seen) })}</small>}</span>
            </div>
          ))}
        </div>
      ) : (
        <p className="rnopick">{t("rel_noPick")}</p>
      )}
      <p className="vwhy">{relSentence(t, rel, m.home.name, m.away.name)}</p>
      <details className="rdet">
        <summary>{t("rel_details")}</summary>
        <RelCriteria c={rel.criteria} />
        {rel.risks.length > 0 && (
          <div className="rrisks">{rel.risks.map((k) => <span key={k} className="wtag">⚠️ {cap(t(`rel_r_${k}`))}</span>)}</div>
        )}
      </details>
      <div className="vfoot">
        <span className="faint num">{t("rel_games", { h: rel.games[0], a: rel.games[1] })}</span>
        <Link href={href} className="linkbtn">{t("vb_open")} →</Link>
      </div>
    </article>
  );
}

/** Round gauge with the index in the middle. */
export function RelGauge({ score, size = 52 }: { score: number; size?: number }) {
  const level = levelOfScore(score);
  const r = 22;
  const c = 2 * Math.PI * r;
  return (
    <span className={`rgauge ${level}`} style={{ width: size, height: size }} aria-label={`${score}/100`}>
      <svg viewBox="0 0 52 52" width={size} height={size} aria-hidden="true">
        <circle cx="26" cy="26" r={r} className="trk" />
        <circle cx="26" cy="26" r={r} className="val" strokeDasharray={`${(c * score) / 100} ${c}`} transform="rotate(-90 26 26)" />
      </svg>
      <b className="num">{score}</b>
    </span>
  );
}

/** Placeholder row shown under the blur to non-subscribers: real fixtures, no number at all. */
export function RelLockedRow({ m }: { m: RelTeaser }) {
  const { locale } = useApp();
  return (
    <div className="rcard locked" aria-hidden="true">
      <div className="rc-head">
        <span className="vteams"><Crest team={m.home} size={18} /><b>{m.home.name}</b><span className="vsx">vs</span><b>{m.away.name}</b><Crest team={m.away} size={18} /></span>
        <span className="rgauge medium" style={{ width: 52, height: 52 }}><b>??</b></span>
      </div>
      <div className="vmeta faint"><CompBadge comp={m.comp} size={14} /> {compLabel(locale, m.comp)} · {fmtTime(locale, m.fixture.date)}</div>
      <div className="rpicks"><div className="rpick"><span className="vmarket">██████ ████</span><span className="rp-n num"><b>██%</b></span></div></div>
      <p className="vwhy">████████ ██████ ████ ███████████ ██████ ████ ██████.</p>
    </div>
  );
}

/** Matches that kicked off: shown apart, without index or market, since betting before the match is over. */
export function RelLiveList({ list }: { list: RelTeaser[] }) {
  const { t, locale } = useApp();
  if (!list.length) return null;
  return (
    <div className="rlive">
      <h3><span className="live-dot" aria-hidden="true" /> {t("rel_live_title")} <small className="num">{list.length}</small></h3>
      <p className="faint">{t("rel_live_sub")}</p>
      {list.map((m) => (
        <div key={m.fixture.id} className="rlive-row">
          <span className="vteams"><Crest team={m.home} size={16} />{m.home.name} – {m.away.name}<Crest team={m.away} size={16} /></span>
          <span className="faint num"><CompBadge comp={m.comp} size={12} /> {compLabel(locale, m.comp)} · {fmtTime(locale, m.fixture.date)}</span>
        </div>
      ))}
    </div>
  );
}

/** The lock box over the blurred list. */
export function RelLock({ n }: { n: number }) {
  const app = useApp();
  const { t } = app;
  return (
    <div className="lock-over">
      <div className="lock-box">
        <div style={{ color: "var(--accent-2)" }}>{Icon.lock()}</div>
        <h3>{n ? t("rel_lockedTitle", { n }) : t("rel_lockedTitle0")}</h3>
        <p className="muted" style={{ fontSize: 13 }}>{t("rel_lockedText")}</p>
        {!app.user && <p style={{ fontSize: 13, margin: "6px 0 0" }}>🎁 {t("rel_freeSignup")}</p>}
        {app.user ? (
          <button className="btn primary" onClick={() => app.openModal({ kind: "plans" })}>🔓 {t("rel_unlock")}</button>
        ) : (
          <button className="btn primary" onClick={() => app.openModal({ kind: "auth", mode: "signup" })}>🔓 {t("rel_unlock")}</button>
        )}
      </div>
    </div>
  );
}

/** Home page card: the top match of the day for subscribers, a lock for everyone else. */
export function RelTeaserCard() {
  const { t } = useApp();
  const data = useRelData();
  if (data === undefined || !data) return null;
  const top = data.matches[0] ?? data.free;
  const n = data.locked ? data.count ?? 0 : data.matches.length;
  return (
    <Link href="/surs" className="card vteaser rteaser">
      <div className="vt-head">
        <h2 className="sec-title" style={{ margin: 0 }}>{t("rel_cardTitle")} <span className="pill new">{t("new")}</span></h2>
        {data.locked && data.free ? <span className="pill new">🎁 {t("rel_freeTag")}</span> : data.locked && data.freeDone ? <span className="rt-lock">🎁 {t("rel_freeTomorrow")}</span> : data.locked ? <span className="rt-lock">🔒 {t("rel_subOnly")}</span> : <span className="vt-n num">{n}</span>}
      </div>
      <p className="muted" style={{ margin: "4px 0 10px", fontSize: 13 }}>{n ? t("rel_cardSub", { n }) : t("rel_cardNone")}</p>
      {top && (
        <div className="vt-top">
          <span className="vteams"><Crest team={top.home} size={16} />{top.home.name} – {top.away.name}<Crest team={top.away} size={16} /></span>
          <span className="vt-pick">
            <RelBadge score={top.rel.score} />
            {top.rel.picks[0] && <b>{relMarket(t, top.rel.picks[0].market, top.home.name, top.away.name)}</b>}
          </span>
        </div>
      )}
      <span className="btn primary sm" style={{ marginTop: 10 }}>🛡️ {t("rel_cardCta")} →</span>
    </Link>
  );
}

/** The reliability block of one analysed match (Result page). */
export function MatchReliability({ rel, locked, P }: { rel: Reliability | null; locked: boolean; P: Prediction }) {
  const app = useApp();
  const { t } = app;
  if (locked) {
    return (
      <section className="card rmatch">
        <h2 className="sec-title">🛡️ {t("rel_index")} <span className="pill new">{t("new")}</span></h2>
        <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
          <span className="muted">🔒 {t("rel_matchLocked")}</span>
          <button className="btn primary sm" onClick={() => app.openModal({ kind: "plans" })}>🔓 {t("rel_unlock")}</button>
        </div>
      </section>
    );
  }
  return (
    <section className="card rmatch">
      <h2 className="sec-title">🛡️ {t("rel_index")} <span className="pill new">{t("new")}</span></h2>
      {!rel ? (
        <p className="muted">{t("rel_matchNone")}</p>
      ) : (
        <>
          <div className="rm-top">
            <RelGauge score={rel.score} size={64} />
            <div>
              <b className={`rlvl ${rel.level}`}>{t(`rel_l_${rel.level}`)}</b>
              <p className="vwhy" style={{ marginTop: 4 }}>{relSentence(t, rel, P.home.name, P.away.name)}</p>
            </div>
          </div>
          {rel.picks.length > 0 && (
            <div className="rpicks">
              <span className="label">{t("rel_solid")}</span>
              {rel.picks.map((p) => (
                <div key={p.market} className="rpick">
                  <span className="vmarket">{relMarket(t, p.market, P.home.name, P.away.name)}</span>
                  {p.seen != null && <span className="rp-n num"><small>{t("rel_seen", { s: pct(p.seen) })}</small></span>}
                </div>
              ))}
            </div>
          )}
          <RelCriteria c={rel.criteria} />
          <p className="faint" style={{ fontSize: 11.5, margin: "10px 0 0" }}>{t("rel_note")} <Link href="/surs">{t("rel_cardCta")} →</Link></p>
        </>
      )}
    </section>
  );
}
