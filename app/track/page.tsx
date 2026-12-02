"use client";
import { useEffect, useState } from "react";
import { useApp } from "@/components/App";
import { Crest } from "@/components/Crest";
import { compLabel, fmtDate } from "@/components/format";
import { LOCALE_TAG, pct } from "@/lib/i18n";
import type { TrackRow, TrackSummary } from "@/lib/engine";
import type { Competition, Team } from "@/lib/types";

interface Data {
  summary: TrackSummary;
  perComp: { comp: Competition; summary: TrackSummary }[];
  last: (TrackRow & { home: Team; away: Team })[];
}

export default function Track() {
  const { t, locale, status } = useApp();
  const [d, setD] = useState<Data | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => {
    fetch("/api/track").then((r) => (r.ok ? r.json() : Promise.reject())).then(setD, () => setErr(true));
  }, []);
  const num = (x: number) => x.toLocaleString(LOCALE_TAG[locale], { maximumFractionDigits: 3 });
  const lab = ["1", locale === "en" ? "X" : "N", "2"];
  return (
    <div className="col wide">
      <header className="page-head"><h1>{t("track")}</h1><p>{t("tr_sub")}</p></header>
      <p className="faint" style={{ textAlign: "center", fontSize: 12.5, marginTop: -8 }}>
        {t("tr_note")} {t("tr_noLook")}
        {status?.provider === "demo" && <> <span className="demo-badge">{t("demo")}</span></>}
      </p>
      {err && <div className="card empty">Données indisponibles pour le moment.</div>}
      {!d && !err && <p className="muted">…</p>}
      {d && (
        <div className="stack">
          <div className="tiles">
            <div className="tile"><b className="num">{d.summary.n}</b><small>{t("tr_matches")}</small></div>
            <div className="tile"><b className="num">{pct(d.summary.hit)}%</b><small>{t("tr_hit")}</small></div>
            <div className="tile"><b className="num">{num(d.summary.brier)}</b><small>{t("tr_brier")} · {t("tr_brierNote")}</small></div>
            <div className="tile"><b className="num">{pct(d.summary.over)}%</b><small>{t("tr_over")}</small></div>
          </div>
          <section className="card">
            <h2 className="sec-title">🎯 {t("tr_calib")}<small>{t("tr_calibNote")}</small></h2>
            <div className="calib">
              {d.summary.calib.filter((c) => c.n).map((c) => (
                <div className="col2" key={c.lo}>
                  <div className="bars">
                    <i style={{ height: `${c.pred * 120}px`, background: "var(--accent)" }} title={`${t("tr_pred")} ${pct(c.pred)}%`} />
                    <i style={{ height: `${c.obs * 120}px`, background: "var(--accent-2)" }} title={`${t("tr_obs")} ${pct(c.obs)}%`} />
                  </div>
                  <small className="num">{pct(c.pred)}% / {pct(c.obs)}%</small>
                  <small className="num">n={c.n}</small>
                </div>
              ))}
            </div>
            <div className="legend"><span><i style={{ background: "var(--accent)" }} />{t("tr_pred")}</span><span><i style={{ background: "var(--accent-2)" }} />{t("tr_obs")}</span></div>
          </section>
          <section className="card">
            <h2 className="sec-title">🏆 {t("tr_byComp")}</h2>
            <div className="tbl-wrap">
              <table>
                <thead><tr><th className="team">{t("competitions")}</th><th>{t("tr_matches")}</th><th>{t("tr_hit")}</th><th>Brier</th><th>+/- 2,5</th></tr></thead>
                <tbody>
                  {d.perComp.map(({ comp, summary: s }) => (
                    <tr key={comp.id}><td className="team">{comp.flag} {compLabel(locale, comp)}</td><td>{s.n}</td><td>{pct(s.hit)}%</td><td>{num(s.brier)}</td><td>{pct(s.over)}%</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <section className="card">
            <h2 className="sec-title">🕑 {t("tr_last")}</h2>
            {d.last.map((r) => (
              <div className="kv" key={r.fixture.id} style={{ alignItems: "center" }}>
                <span className="faint num" style={{ fontSize: 12, width: 56 }}>{fmtDate(locale, r.fixture.date)}</span>
                <span className="row" style={{ gap: 6, flex: 1, minWidth: 0 }}>
                  <Crest team={r.home} size={16} />{r.home?.name} <b className="num">{r.fixture.hs}-{r.fixture.as}</b> {r.away?.name}<Crest team={r.away} size={16} />
                </span>
                <span className="num" style={{ fontSize: 12 }}>{t("tr_pick")} {lab[r.pick]} ({pct(r.pr[r.pick])}%)</span>
                <b className={r.hit ? "ok-i" : "ko-i"} style={{ width: 20, textAlign: "right" }}>{r.hit ? "✓" : "✗"}</b>
              </div>
            ))}
          </section>
        </div>
      )}
    </div>
  );
}
