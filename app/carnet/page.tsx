"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useApp } from "@/components/App";
import { NeedLogin } from "@/components/Shell";
import { CountUp } from "@/components/CountUp";
import { LOCALE_TAG } from "@/lib/locale";
import { betStats, budgetLevel, levelAfter, money, parisDay, parisMonth, parseCoupon, type Bet, type BetStatus, type Currency } from "@/lib/betlog";

type Log = { bets: Bet[]; budget: number | null; currency: Currency };
const EMPTY: Log = { bets: [], budget: null, currency: "EUR" };

/** Reads and writes the log: the server with real accounts, the browser in demo mode. */
function useLog(accounts: boolean, who: string) {
  const key = `pf_betlog_${who}`;
  const [log, setLog] = useState<Log | null>(null);
  const [error, setError] = useState(false);
  const save = (l: Log) => {
    try { localStorage.setItem(key, JSON.stringify(l)); } catch { /* ignore */ }
  };
  const load = useCallback(async () => {
    if (!accounts) {
      try { setLog({ ...EMPTY, ...JSON.parse(localStorage.getItem(key) ?? "null") }); } catch { setLog(EMPTY); }
      return;
    }
    try {
      const r = await fetch("/api/bets", { cache: "no-store" });
      if (!r.ok) throw new Error(String(r.status));
      setLog(await r.json());
    } catch {
      setError(true);
      setLog(EMPTY);
    }
  }, [accounts, key]);
  useEffect(() => { load(); }, [load]);

  const api = async (method: string, url: string, body?: unknown) => {
    const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    if (!r.ok) throw new Error(String(r.status));
    return r.json();
  };
  const update = (f: (l: Log) => Log) => setLog((l) => { const n = f(l ?? EMPTY); if (!accounts) save(n); return n; });

  return {
    log,
    error,
    async add(b: Omit<Bet, "id" | "status">) {
      const bet: Bet = accounts ? (await api("POST", "/api/bets", b)).bet : { ...b, id: crypto.randomUUID(), status: "pending" };
      update((l) => ({ ...l, bets: [bet, ...l.bets] }));
    },
    async setStatus(id: string, status: BetStatus) {
      if (accounts) await api("PATCH", "/api/bets", { id, status });
      update((l) => ({ ...l, bets: l.bets.map((b) => (b.id === id ? { ...b, status } : b)) }));
    },
    async remove(id: string) {
      if (accounts) await api("DELETE", `/api/bets?id=${encodeURIComponent(id)}`);
      update((l) => ({ ...l, bets: l.bets.filter((b) => b.id !== id) }));
    },
    async settings(budget: number | null, currency: Currency) {
      if (accounts) await api("PUT", "/api/bets/settings", { budget, currency });
      update((l) => ({ ...l, budget, currency }));
    },
  };
}

export default function Carnet() {
  const app = useApp();
  const { t, locale } = app;
  const L = useLog(app.accounts, app.user?.email ?? "x");
  const [label, setLabel] = useState("");
  const [stake, setStake] = useState("");
  const [odds, setOdds] = useState("");
  const [coupon, setCoupon] = useState("");
  const [pasteOpen, setPasteOpen] = useState(false);
  const [reading, setReading] = useState(false);
  const [budgetIn, setBudgetIn] = useState("");
  const [busy, setBusy] = useState(false);
  const log = L.log;
  const month = parisMonth();
  const s = useMemo(() => betStats(log?.bets ?? [], month), [log, month]);
  useEffect(() => { if (log) setBudgetIn(log.budget ? String(log.budget) : ""); }, [log?.budget]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!app.ready) return null;
  if (!app.user) return <NeedLogin />;
  if (!log) return null;

  const cur = log.currency;
  const fmt = (x: number) => money(x, cur, LOCALE_TAG[locale]);
  const level = budgetLevel(s.monthStaked, log.budget);
  const used = log.budget ? Math.min(100, (s.monthStaked / log.budget) * 100) : 0;
  const n = (v: string) => Number(v.replace(/\s/g, "").replace(",", "."));

  const add = async () => {
    const st = n(stake), od = n(odds);
    if (!label.trim() || !(st > 0) || !(od >= 1) || busy) return;
    const after = levelAfter(s.monthStaked, st, log.budget);
    if (after === "over" && level !== "over") app.toast("⛔ " + t("bl_overToast"));
    else if (after === "warn" && level === "ok") app.toast("⚠️ " + t("bl_warnToast"));
    setBusy(true);
    try {
      await L.add({ label: label.trim(), stake: st, odds: od, placed_on: parisDay() });
      setLabel(""); setStake(""); setOdds(""); setCoupon(""); setPasteOpen(false);
    } catch {
      app.toast(t("bl_err"));
    } finally {
      setBusy(false);
    }
  };

  const readCoupon = async () => {
    if (!coupon.trim()) return;
    setReading(true);
    try {
      let c = parseCoupon(coupon);
      try {
        const r = await fetch("/api/bets/parse", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: coupon }) });
        if (r.ok) c = (await r.json()).coupon;
      } catch { /* the built-in reader is enough */ }
      if (c.label) setLabel(c.label);
      if (c.odds) setOdds(String(c.odds));
      if (c.stake) setStake(String(c.stake));
    } finally {
      setReading(false);
    }
  };

  const saveBudget = async (currency = cur) => {
    const v = budgetIn.trim() ? n(budgetIn) : null;
    if (v !== null && !(v > 0)) return;
    try { await L.settings(v, currency); app.toast("✓"); } catch { app.toast(t("bl_err")); }
  };

  const ret = log.bets.length ? log.bets : [];
  return (
    <div className="col">
      <header className="page-head"><h1>{t("bl_title")}</h1><p>{t("bl_sub")}</p></header>
      {L.error && <div className="archived">{t("bl_loadErr")}</div>}

      {/* Budget */}
      <section className={`card bl-budget ${level}`}>
        <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
          <h3 style={{ margin: 0 }}>{t("bl_budget")}</h3>
          <div className="seg" role="group" aria-label={t("bl_currency")}>
            {(["EUR", "XOF"] as Currency[]).map((c) => (
              <button key={c} className={c === cur ? "on" : ""} onClick={() => saveBudget(c)}>{c === "EUR" ? "€ EUR" : "FCFA"}</button>
            ))}
          </div>
        </div>
        {log.budget ? (
          <>
            <div className="bl-spent">
              <b className="num">{fmt(s.monthStaked)}</b> <span className="faint">/ {fmt(log.budget)} {t("bl_thisMonth")}</span>
            </div>
            <div className={`bar bl-bar ${level}`}><i style={{ width: `${used}%` }} /></div>
            {level === "warn" && <p className="bl-alert warn">⚠️ {t("bl_warn", { left: fmt(log.budget - s.monthStaked) })}</p>}
            {level === "over" && <p className="bl-alert over">⛔ {t("bl_over")}</p>}
          </>
        ) : (
          <p className="muted" style={{ fontSize: 13 }}>{t("bl_noBudget")}</p>
        )}
        <div className="bl-row">
          <input inputMode="decimal" placeholder={t("bl_budgetPh")} value={budgetIn} onChange={(e) => setBudgetIn(e.target.value.slice(0, 12))} />
          <button className="btn" onClick={() => saveBudget()}>{t("bl_setBudget")}</button>
        </div>
      </section>

      {/* Real results */}
      <section className="bl-stats">
        <div className="card"><small className="faint">{t("bl_profit")}</small><b className={`num ${s.profit >= 0 ? "pos" : "neg"}`}>{s.profit >= 0 ? "+" : ""}{fmt(s.profit)}</b></div>
        <div className="card"><small className="faint">{t("bl_roi")}</small><b className={`num ${(s.roi ?? 0) >= 0 ? "pos" : "neg"}`}>{s.roi === null ? "—" : `${s.roi >= 0 ? "+" : ""}${(s.roi * 100).toFixed(1)} %`}</b></div>
        <div className="card"><small className="faint">{t("bl_winRate")}</small><b className="num">{s.winRate === null ? "—" : <><CountUp to={Math.round(s.winRate * 100)} /> %</>}</b></div>
        <div className="card"><small className="faint">{t("bl_staked")}</small><b className="num">{fmt(s.staked)}</b><small className="faint">{t("bl_pending", { n: s.pending })}</small></div>
      </section>

      {/* Add a bet */}
      <section className="card">
        <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
          <h3 style={{ margin: 0 }}>{t("bl_add")}</h3>
          <button className="linkbtn" onClick={() => setPasteOpen(!pasteOpen)}>📋 {t("bl_paste")}</button>
        </div>
        {pasteOpen && (
          <div className="bl-paste">
            <textarea rows={5} placeholder={t("bl_pastePh")} value={coupon} onChange={(e) => setCoupon(e.target.value.slice(0, 4000))} />
            <button className="btn" disabled={!coupon.trim() || reading} onClick={readCoupon}>{reading ? "…" : t("bl_read")}</button>
          </div>
        )}
        <div className="bl-form">
          <input className="bl-label" placeholder={t("bl_labelPh")} value={label} onChange={(e) => setLabel(e.target.value.slice(0, 300))} />
          <input inputMode="decimal" placeholder={`${t("bl_stake")} (${cur === "EUR" ? "€" : "FCFA"})`} value={stake} onChange={(e) => setStake(e.target.value.slice(0, 12))} />
          <input inputMode="decimal" placeholder={t("bl_odds")} value={odds} onChange={(e) => setOdds(e.target.value.slice(0, 8))} />
          <button className="btn primary" disabled={busy || !label.trim() || !(n(stake) > 0) || !(n(odds) >= 1)} onClick={add}>＋ {t("bl_save")}</button>
        </div>
        {n(stake) > 0 && n(odds) >= 1 && <p className="faint" style={{ fontSize: 12.5, margin: "8px 0 0" }}>{t("bl_potential", { g: fmt(n(stake) * n(odds)) })}</p>}
      </section>

      {/* The bets */}
      <section className="card">
        <h3>{t("bl_list", { n: s.count })}</h3>
        {!ret.length ? (
          <p className="muted" style={{ fontSize: 13 }}>{t("bl_empty")}</p>
        ) : (
          <ul className="bl-list">
            {ret.map((b) => (
              <li key={b.id} className={`bl-bet ${b.status}`}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <b>{b.label}</b>
                  <small className="faint">
                    {new Date(b.placed_on + "T12:00:00").toLocaleDateString(LOCALE_TAG[locale], { day: "numeric", month: "short" })} · {fmt(b.stake)} × {b.odds.toFixed(2)}
                    {b.status === "won" && <> · <span className="pos">+{fmt(b.stake * b.odds - b.stake)}</span></>}
                    {b.status === "lost" && <> · <span className="neg">−{fmt(b.stake)}</span></>}
                  </small>
                </div>
                <div className="seg sm">
                  {(["won", "lost", "void"] as BetStatus[]).map((st) => (
                    <button key={st} className={b.status === st ? "on" : ""} title={t(`bl_st_${st}`)} onClick={() => L.setStatus(b.id, b.status === st ? "pending" : st).catch(() => app.toast(t("bl_err")))}>
                      {st === "won" ? "✓" : st === "lost" ? "✗" : "↺"}
                    </button>
                  ))}
                </div>
                <button className="icon-btn" aria-label={t("cc_remove")} onClick={() => L.remove(b.id).catch(() => app.toast(t("bl_err")))}>×</button>
              </li>
            ))}
          </ul>
        )}
      </section>
      <p className="faint" style={{ fontSize: 12 }}>{t("bl_note")}</p>
    </div>
  );
}
