"use client";
import "../scan.css";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { scanT } from "@/components/scan/strings";
import { useApp } from "@/components/App";
import { Crest } from "@/components/Crest";
import { CountUp } from "@/components/CountUp";
import { TeamField } from "@/components/TeamField";
import { ShareButton } from "@/components/ShareButton";
import { Icon } from "@/components/icons";
import { PLANS } from "@/lib/plans";
import { LEG_KEYS, type LegKey } from "@/lib/combos";
import { MAX_LEGS, valueOf } from "@/lib/comboCheck";
import type { Team } from "@/lib/types";

type Leg = { home: Team; away: Team; key?: LegKey; scorer?: string };
type Tier = "reasonable" | "moderate" | "risky" | "very_risky";
interface Result {
  matches?: { id: string; home: Team; away: Team }[];
  p: number;
  fair: number | null;
  tier: Tier;
  legs: { match: string; label: string; p: number }[];
  weakest: { match: string; label: string; p: number } | null;
  swap: { match: string; from: string; to: string | null; toKey: LegKey | null; p: number } | null;
  verdict: { text: string; source: "claude" | "template" };
  shorter: { dropped: { match: string; label: string; p: number }[]; p: number; legs: number } | null;
  keep: number;
}

const TIER_COLOR: Record<Tier, string> = { reasonable: "#34d399", moderate: "#38bdf8", risky: "#fbbf24", very_risky: "#f87171" };
const mkey = (a: Team, b: Team) => [a.id, b.id].sort().join("|");
// Long combos can fall well under 1 %: keep a readable figure.
const fmtP = (p: number) => (p < 0.001 ? "< 0,1" : p < 0.1 ? (p * 100).toFixed(1) : String(Math.round(p * 100)));

/** A believable example shown blurred to free users; never real numbers. */
const DECOY: Result = {
  p: 0.38,
  fair: 2.63,
  tier: "risky",
  legs: [
    { match: "a", label: "Victoire ●●●●●", p: 0.62 },
    { match: "a", label: "Plus de 1,5 but", p: 0.78 },
    { match: "b", label: "Les deux équipes marquent", p: 0.55 },
  ],
  weakest: { match: "b", label: "Les deux équipes marquent", p: 0.55 },
  swap: { match: "b", from: "Les deux équipes marquent", to: "Plus de 1,5 but", toKey: "o15", p: 0.47 },
  verdict: { text: "●●●●● ●●● ●●●●●● ●● ●●●●● ●●●● ●●●●●●●●● ●●● ●●●●● ●● ●●●● ●●●●●●●● ●●●●● ●●● ●●●●●● ●●●●.", source: "template" },
  shorter: null,
  keep: 0.86,
};

export default function ComboPage() {
  const app = useApp();
  const { t, locale, user, plan } = app;
  const paid = !!user && PLANS[plan].full;
  const [home, setHome] = useState<Team | null>(null);
  const [away, setAway] = useState<Team | null>(null);
  const [pick, setPick] = useState("m:1");
  const [scorers, setScorers] = useState<{ name: string; side: "home" | "away"; p: number }[] | null>(null);
  const [legs, setLegs] = useState<Leg[]>([]);
  const [res, setRes] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const st = useMemo(() => scanT(locale), [locale]);

  // Scorers of the chosen match, when the data plan has player stats.
  useEffect(() => {
    setScorers(null);
    if (!paid || !home || !away || home.id === away.id) return;
    let off = false;
    fetch(`/api/combos/options?team1=${encodeURIComponent(home.id)}&team2=${encodeURIComponent(away.id)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => !off && setScorers(j?.scorers ?? null), () => {});
    return () => { off = true; };
  }, [home, away, paid]);

  const label = (l: Leg) => (l.scorer ? t("cc_scorer", { n: l.scorer }) : t(`cb_${l.key}`, { h: l.home.name, a: l.away.name }));

  const add = () => {
    if (!home || !away || home.id === away.id || legs.length >= MAX_LEGS) return;
    const leg: Leg = pick.startsWith("s:") ? { home, away, scorer: pick.slice(2) } : { home, away, key: pick.slice(2) as LegKey };
    if (legs.some((l) => mkey(l.home, l.away) === mkey(home, away) && l.key === leg.key && l.scorer === leg.scorer)) return;
    setLegs([...legs, leg]);
    setRes(null);
  };

  const analyze = async (list = legs) => {
    if (!list.length || busy) return;
    setBusy(true);
    setErr("");
    try {
      const r = await fetch("/api/combos/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ locale, legs: list.map((l) => ({ team1Id: l.home.id, team2Id: l.away.id, key: l.key, scorer: l.scorer })) }),
      });
      if (r.status === 403) { app.openModal({ kind: "plans" }); return; }
      if (!r.ok) throw new Error(String(r.status));
      setRes(await r.json());
      requestAnimationFrame(() => document.getElementById("cc-result")?.scrollIntoView({ behavior: "smooth", block: "start" }));
    } catch {
      setErr(t("cc_err"));
    } finally {
      setBusy(false);
    }
  };

  const applySwap = () => {
    if (!res?.swap) return;
    const s = res.swap;
    const i = legs.findIndex((l) => mkey(l.home, l.away) === s.match && label(l) === s.from);
    if (i < 0) return;
    const next = s.toKey ? legs.map((l, j) => (j === i ? { home: l.home, away: l.away, key: s.toKey! } : l)) : legs.filter((_, j) => j !== i);
    setLegs(next);
    analyze(next);
  };

  const applyShorter = () => {
    if (!res?.shorter) return;
    const drop = res.shorter.dropped;
    const next = legs.filter((l) => !drop.some((d) => d.match === mkey(l.home, l.away) && d.label === label(l)));
    if (next.length === legs.length) return;
    setLegs(next);
    analyze(next);
  };

  if (!app.ready) return null;
  const sameTeam = !!home && !!away && home.id === away.id;

  return (
    <div className="col">
      <header className="page-head">
        <h1>{t("cc_title")}</h1>
        <p>{t("cc_sub")}</p>
      </header>

      <Link href="/combo/scan" className="card sc-entry">
        <span className="sc-ico" aria-hidden="true">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></svg>
        </span>
        <div>
          <b>{st("entryTitle")}</b>
          <small>{st("entryText")}</small>
        </div>
        <span className="btn primary sm">📷 {st("entryCta")}</span>
      </Link>

      {!paid ? (
        <div className="lock-wrap">
          <div className="blurred" aria-hidden="true" inert>
            <Verdict r={DECOY} t={t} />
          </div>
          <div className="lock-over">
            <div className="lock-box">
              <div style={{ color: "var(--accent-2)" }}>{Icon.lock()}</div>
              <h3>{t("cc_lockTitle")}</h3>
              <p className="muted" style={{ fontSize: 13, margin: "6px 0 12px" }}>{t("cc_lockText")}</p>
              {user ? (
                <button className="btn primary" onClick={() => app.openModal({ kind: "plans" })}>🔓 {t("goPremium")}</button>
              ) : (
                <button className="btn primary" onClick={() => app.openModal({ kind: "auth", mode: "signup" })}>{t("signup")}</button>
              )}
            </div>
          </div>
        </div>
      ) : (
        <>
          <section className="card cc-build">
            <div className="cc-teams">
              <TeamField id="cc-home" placeholder={t("cc_home")} value={home} onPick={setHome} />
              <span className="faint">vs</span>
              <TeamField id="cc-away" placeholder={t("cc_away")} value={away} onPick={setAway} />
            </div>
            <div className="cc-pick">
              <label className="cc-select">
                <span className="faint">{t("cc_market")}</span>
                <select value={pick} onChange={(e) => setPick(e.target.value)}>
                  <optgroup label={t("cc_marketsGroup")}>
                    {LEG_KEYS.map((k) => (
                      <option key={k} value={`m:${k}`}>{t(`cb_${k}`, { h: home?.name ?? t("cc_home"), a: away?.name ?? t("cc_away") })}</option>
                    ))}
                  </optgroup>
                  {scorers && scorers.length > 0 && (
                    <optgroup label={t("cc_scorersGroup")}>
                      {scorers.map((s) => (
                        <option key={s.name} value={`s:${s.name}`}>{t("cc_scorer", { n: s.name })} · {Math.round(s.p * 100)} %</option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </label>
              <button className="btn" disabled={!home || !away || sameTeam || legs.length >= MAX_LEGS} onClick={add}>＋ {t("cc_add")}</button>
            </div>
          </section>

          <section className="card">
            <h3 className="row" style={{ justifyContent: "space-between" }}>
              <span>{t("cc_legs", { n: legs.length })}</span>
            </h3>
            {!legs.length ? (
              <p className="muted" style={{ fontSize: 13 }}>{t("cc_empty")}</p>
            ) : (
              <ul className="cc-legs">
                {legs.map((l, i) => (
                  <li key={i} className="cc-leg">
                    <Crest team={l.home} size={22} />
                    <Crest team={l.away} size={22} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <b>{label(l)}</b>
                      <small className="faint">{l.home.name} – {l.away.name}</small>
                    </div>
                    <button className="icon-btn" aria-label={t("cc_remove")} onClick={() => { setLegs(legs.filter((_, j) => j !== i)); setRes(null); }}>×</button>
                  </li>
                ))}
              </ul>
            )}
            <button className="btn primary cc-go" disabled={!legs.length || busy} onClick={() => analyze()}>
              {busy ? t("cc_analyzing") : `✨ ${t("cc_analyze")}`}
            </button>
            {err && <p style={{ color: "#fca5a5", fontSize: 13, marginTop: 8 }}>{err}</p>}
          </section>

          {res && (
            <div id="cc-result">
              <Verdict r={res} t={t} onApply={applySwap} onShorten={applyShorter} />
            </div>
          )}
        </>
      )}
      <p className="faint" style={{ fontSize: 12 }}>{t("cc_note")}</p>
    </div>
  );
}

function Verdict({ r, t, onApply, onShorten }: { r: Result; t: (k: string, v?: Record<string, string | number>) => string; onApply?: () => void; onShorten?: () => void }) {
  const [odds, setOdds] = useState("");
  const color = TIER_COLOR[r.tier];
  const pc = Math.round(r.p * 100);
  return (
    <section className="card cc-verdict" style={{ ["--tier" as string]: color }}>
      <div className="cc-top">
        <div className="cc-gauge" style={{ ["--p" as string]: Math.max(2, pc) }}>
          <svg viewBox="0 0 36 36" aria-hidden="true">
            <circle className="g-bg" cx="18" cy="18" r="15.9155" pathLength={100} />
            <circle className="g-fg" cx="18" cy="18" r="15.9155" pathLength={100} />
          </svg>
          <b>{r.p < 0.1 ? fmtP(r.p) : <CountUp to={pc} />}<small>%</small></b>
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <span className="cc-tier">{t(`cc_tier_${r.tier}`)}</span>
          <div className="muted" style={{ fontSize: 13, marginTop: 6 }}>{t("cc_chance")}{r.fair ? ` · ${t("cc_fair")} ${r.fair.toFixed(2)}` : ""}</div>
          <div className="cc-scale" aria-hidden="true">
            <i /><i /><i /><i />
            <em style={{ left: `${Math.min(98, Math.max(2, pc))}%` }} />
          </div>
          <div className="cc-scale-l faint">{t("cc_scale")}</div>
        </div>
      </div>

      <ul className="cc-legs">
        {r.legs.map((l, i) => {
          const weak = r.weakest && r.weakest.match === l.match && r.weakest.label === l.label;
          return (
            <li key={i} className={`cc-leg ${weak ? "weak" : ""}`} style={{ animationDelay: `${i * 80}ms` }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <b>{l.label}</b>
                {weak && <small className="cc-weak-tag">⚠ {t("cc_weakest")}</small>}
                <div className="bar"><i style={{ width: `${Math.round(l.p * 100)}%` }} /></div>
              </div>
              <span className="num">{Math.round(l.p * 100)} %<small className="faint"> {t("cc_alone")}</small></span>
            </li>
          );
        })}
      </ul>

      <div className="cc-ai">
        <div className="row" style={{ gap: 8, marginBottom: 6 }}>
          <span className="cc-ai-dot">{Icon.chat({ size: 14 })}</span>
          <b>{t("cc_verdict")}</b>
          {r.verdict.source === "claude" && <span className="pill">IA</span>}
        </div>
        <p style={{ whiteSpace: "pre-wrap" }}>{r.verdict.text}</p>
      </div>

      {r.swap && (
        <div className="cc-swap">
          <div style={{ flex: 1, minWidth: 0 }}>
            <small className="faint">{t("cc_swap")}</small>
            <div>
              {r.swap.to ? (
                <><s className="faint">{r.swap.from}</s> → <b>{r.swap.to}</b></>
              ) : (
                <b>{t("cc_drop", { from: r.swap.from })}</b>
              )}
            </div>
          </div>
          <span className="num cc-up">{fmtP(r.p)} % → <b>{fmtP(r.swap.p)} %</b></span>
          {onApply && <button className="btn primary" onClick={onApply}>{t("cc_apply")}</button>}
        </div>
      )}

      <Truth r={r} t={t} odds={odds} setOdds={setOdds} onShorten={onShorten} />
      {onApply && (
        <ShareButton
          combo={{
            k: "user",
            p: Math.round(r.p * 1000) / 10,
            tier: r.tier,
            fair: r.fair ?? undefined,
            legs: r.legs.map((l) => {
              const m = r.matches?.find((x) => x.id === l.match);
              return { l: l.label, m: m ? `${m.home.name} – ${m.away.name}` : "", p: Math.round(l.p * 100) };
            }),
          }}
        />
      )}
    </section>
  );
}

/** "La vérité du combiné": what the bookmaker's margin costs, the value of the user's price, and a shorter version. */
function Truth({ r, t, odds, setOdds, onShorten }: { r: Result; t: (k: string, v?: Record<string, string | number>) => string; odds: string; setOdds(v: string): void; onShorten?: () => void }) {
  const n = r.legs.length;
  const keep = Math.round(r.keep * 100);
  const o = Number(odds.replace(",", "."));
  const v = o > 1 ? valueOf(r.p, o) : null;
  return (
    <div className="cc-truth">
      <div className="row" style={{ gap: 8, marginBottom: 8 }}>
        <span className="cc-ai-dot" style={{ background: "linear-gradient(90deg,#f59e0b,#f87171)" }}>€</span>
        <b>{t("ct_title")}</b>
      </div>
      <p className="muted" style={{ fontSize: 13.5, margin: "0 0 8px" }}>{t("ct_margin", { n, k: keep, lost: 100 - keep })}</p>
      <div className="ct-bar" aria-hidden="true">
        <i style={{ width: `${keep}%` }} />
        <em style={{ width: `${100 - keep}%` }} />
      </div>
      <div className="ct-legend faint"><span>{t("ct_back", { k: keep })}</span><span>{t("ct_lost", { lost: 100 - keep })}</span></div>

      <label className="ct-odds">
        <span>{t("ct_oddsLabel")}</span>
        <input inputMode="decimal" placeholder={r.fair ? r.fair.toFixed(2) : "5.00"} value={odds} onChange={(e) => setOdds(e.target.value.slice(0, 8))} />
      </label>
      {v !== null && (
        <p className={`ct-value ${v >= 0 ? "good" : "bad"}`}>
          {v >= 0 ? t("ct_valueGood", { g: (v * 100).toFixed(0) }) : t("ct_valueBad", { g: (-v * 100).toFixed(0) })}
          {r.fair ? ` ${t("ct_fairCmp", { f: r.fair.toFixed(2) })}` : ""}
        </p>
      )}

      {r.shorter && (
        <div className="cc-swap" style={{ borderColor: "rgba(56,189,248,.5)", background: "rgba(56,189,248,.06)" }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <small className="faint">{t("ct_shorter", { n: r.shorter.legs })}</small>
            <div style={{ fontSize: 13.5 }}>{t("ct_without")} {r.shorter.dropped.map((d) => `« ${d.label} »`).join(", ")}</div>
          </div>
          <span className="num cc-up">{fmtP(r.p)} % → <b>{fmtP(r.shorter.p)} %</b></span>
          {onShorten && <button className="btn" onClick={onShorten}>{t("cc_apply")}</button>}
        </div>
      )}
    </div>
  );
}
