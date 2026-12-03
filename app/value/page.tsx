"use client";
import { useEffect, useState } from "react";
import { useApp } from "@/components/App";
import { Icon } from "@/components/icons";
import { fmtDate, fmtTime } from "@/components/format";
import { LockedRow, ValueCard, isLocked, marketName, odds2, useBankroll, useValueData, type LockedBet } from "@/components/ValueBets";
import { LOCALE_TAG, pct } from "@/lib/i18n";
import type { ValueOut } from "@/lib/service";
import type { ValueRecord } from "@/lib/valueStore";

/** Value bets of the day, best first, with the advised stake and the public record. */
export default function ValuePage() {
  const app = useApp();
  const { t, locale } = app;
  const data = useValueData();
  const [simple, setSimple] = useState(false);
  const [bankroll, setBankroll] = useBankroll();
  const [rec, setRec] = useState<ValueRecord | null>(null);

  useEffect(() => {
    try { setSimple(localStorage.getItem("pf_vb_simple") === "1"); } catch { /* ignore */ }
    fetch("/api/value/record").then((r) => (r.ok ? r.json() : null)).then(setRec, () => setRec(null));
  }, []);
  const mode = (s: boolean) => {
    setSimple(s);
    try { localStorage.setItem("pf_vb_simple", s ? "1" : "0"); } catch { /* ignore */ }
  };

  const open = (data?.bets ?? []).filter((b): b is ValueOut => !isLocked(b));
  const locked = (data?.bets ?? []).filter((b): b is LockedBet => isLocked(b));

  return (
    <div className="col value-page">
      <header className="page-head">
        <h1>💎 {t("vb_title")} <span className="pill new">{t("new")}</span></h1>
        <p>{t("vb_sub")}</p>
      </header>

      <section className="card vexplain">
        <p>{t("vb_what", { p: 50, f: odds2(locale, 2), o: odds2(locale, 2.4), v: 20 })}</p>
        <div className="vflow num" aria-hidden="true">
          <span><small>{t("vb_model")}</small><b>50%</b></span>
          <i>→</i>
          <span><small>{t("vb_fair")}</small><b>{odds2(locale, 2)}</b></span>
          <i>≠</i>
          <span><small>Bookmaker</small><b>{odds2(locale, 2.4)}</b></span>
          <i>=</i>
          <span className="hl"><small>Value</small><b>+20%</b></span>
        </div>
      </section>

      <div className="vbar">
        <div className="seg" role="group" aria-label={t("vb_mode")}>
          <button className={simple ? "on" : ""} onClick={() => mode(true)}>👍 {t("vb_simple")}</button>
          <button className={!simple ? "on" : ""} onClick={() => mode(false)}>📊 {t("vb_expert")}</button>
        </div>
        <label className="vbank">
          <span>{t("vb_bankroll")}</span>
          <input
            inputMode="numeric"
            placeholder={t("vb_bankrollPh")}
            value={bankroll ?? ""}
            onChange={(e) => {
              const n = Number(e.target.value.replace(/[^\d]/g, ""));
              setBankroll(n > 0 ? n : null);
            }}
          />
        </label>
      </div>

      {data?.sample && <p className="vsample">{t("vb_sample")}</p>}

      <section className="card">
        <h2 className="sec-title">
          🔎 {t("vb_markets")}
          {data && <small>{t("vb_updated", { t: fmtTime(locale, data.at) })}</small>}
        </h2>
        {data === undefined ? (
          <div className="vskel"><i /><i /><i /></div>
        ) : !data ? (
          <p className="muted">{t("vb_noOdds")}</p>
        ) : !data.odds ? (
          <div className="empty"><b>⏳</b><p>{t("vb_noOdds")}</p></div>
        ) : !data.bets.length ? (
          <div className="empty"><b>✅</b><p>{t("vb_none")}</p></div>
        ) : (
          <>
            <p className="muted" style={{ fontSize: 12.5, margin: "0 0 10px" }}>{t("vb_scan", { b: data.bets.length, p: data.priced, s: data.scanned })}</p>
            <div className="vlist">
              {open.map((b, i) => (
                <ValueCard key={b.key} bet={b} simple={simple} bankroll={bankroll} free={data.locked && b.key === data.free} rank={data.locked ? undefined : i + 1} />
              ))}
            </div>
            {locked.length > 0 && (
              <div className="lock-wrap" style={{ marginTop: 10 }}>
                <div className="vlist">{locked.slice(0, 4).map((b) => <LockedRow key={b.key} bet={b} />)}</div>
                <div className="lock-over">
                  <div className="lock-box">
                    <div style={{ color: "var(--accent-2)" }}>{Icon.lock()}</div>
                    <h3>{t("vb_lockedTitle", { n: locked.length })}</h3>
                    <p className="muted" style={{ fontSize: 13 }}>{t("vb_lockedText")}</p>
                    <button className="btn primary" onClick={() => app.openModal({ kind: "plans" })}>🔓 {t("vb_unlock")}</button>
                  </div>
                </div>
              </div>
            )}
            <p className="faint" style={{ fontSize: 11.5, margin: "12px 0 0" }}>{t("vb_avgNote")}</p>
          </>
        )}
      </section>

      <section className="card" style={{ marginTop: 14 }} id="bilan">
        <h2 className="sec-title">📈 {t("vb_rec")}{rec?.since && <small>{t("vb_recSince", { d: fmtDate(locale, rec.since + "T12:00:00Z", { day: "numeric", month: "long" }) })}</small>}</h2>
        <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>{t("vb_recSub")}</p>
        {!rec ? (
          <p className="muted">…</p>
        ) : !rec.ready ? (
          <p className="faint">{t("vb_recSetup")}</p>
        ) : !rec.stats.bets ? (
          <p className="faint">{t("vb_recEmpty")}{rec.stats.pending ? ` ${t("vb_recPending", { n: rec.stats.pending })}.` : ""}</p>
        ) : (
          <>
            <div className="hstats">
              <div><b className="num">{rec.stats.bets}</b><span>{t("vb_recBets")}</span><small className="num">{t("vb_recWon")} {rec.stats.won} ({pct(rec.stats.won / rec.stats.bets)}%)</small></div>
              <div><b className={`num ${rec.stats.roi >= 0 ? "pos" : "neg"}`}>{sign(rec.stats.roi)}{pct(rec.stats.roi)}%</b><span>{t("vb_recRoi")}</span><small className="num">{sign(rec.stats.units)}{rec.stats.units.toLocaleString(LOCALE_TAG[locale], { maximumFractionDigits: 1 })} u</small></div>
              <div><b className={`num ${rec.stats.bank >= 0 ? "pos" : "neg"}`}>{sign(rec.stats.bank)}{(rec.stats.bank * 100).toLocaleString(LOCALE_TAG[locale], { maximumFractionDigits: 1 })}%</b><span>{t("vb_recBank")}</span></div>
              <div><b className="num">{odds2(locale, rec.stats.avgOdds)}</b><span>{t("vb_recOdds")}</span></div>
            </div>
            {rec.stats.pending > 0 && <p className="faint" style={{ fontSize: 11.5, margin: "8px 0 0" }}>{t("vb_recPending", { n: rec.stats.pending })}</p>}
            <h3 className="label" style={{ margin: "14px 0 6px" }}>{t("vb_recLast")}</h3>
            <div className="vrec">
              {rec.last.map((r) => (
                <div key={r.id} className={`kv ${r.result}`}>
                  <span>
                    <b>{marketName(t, r.market, r.home_name, r.away_name)}</b> <span className="faint">@ {odds2(locale, r.odds)}</span>
                    <br />
                    <small className="faint">{r.home_name} {r.result_hs != null ? `${r.result_hs}-${r.result_as}` : "–"} {r.away_name} · {fmtDate(locale, r.kickoff)}</small>
                  </span>
                  <span className={`vres ${r.result}`}>{r.result === "won" ? `✅ ${t("vb_won")}` : r.result === "lost" ? `❌ ${t("vb_lost")}` : `↩️ ${t("vb_void")}`}</span>
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      <section className="card" style={{ marginTop: 14 }}>
        <h2 className="sec-title">🧮 {t("vb_how")}</h2>
        <ol className="vhow">
          <li>{t("vb_how1")}</li>
          <li>{t("vb_how2")}</li>
          <li>{t("vb_how3")}</li>
          <li>{t("vb_how4")}</li>
        </ol>
        <p className="vwarn">⚠️ {t("vb_warn")}</p>
      </section>
    </div>
  );
}

const sign = (x: number) => (x > 0 ? "+" : "");
