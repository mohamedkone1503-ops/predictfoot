"use client";
import { useMemo, useState } from "react";
import { useApp } from "./App";
import { LOCALE_TAG, pct } from "@/lib/locale";
import { markets } from "@/lib/markets";
import type { Prediction } from "@/lib/engine";

type Tab = "result" | "half" | "goals" | "handicap";

/** Extra betting markets computed from the model's expected goals. */
export function MoreMarkets({ P }: { P: Prediction }) {
  const { t, locale } = useApp();
  const dec = (x: number) => x.toLocaleString(LOCALE_TAG[locale]);
  const m = useMemo(() => markets(P.lh, P.la), [P.lh, P.la]);
  const [tab, setTab] = useState<Tab>("result");
  const H = P.home.name;
  const A = P.away.name;
  const row = (label: string, p: number, key?: string) => (
    <div className="kv" key={key ?? label}><span>{label}</span><b className="num">{pct(p)}%</b></div>
  );
  const sgn = (n: number) => (n > 0 ? `+${n}` : String(n));
  const side = (s: string) => s.replace(/1/g, H).replace(/2/g, A).replace(/X/g, t("draw"));
  const tabs: [Tab, string][] = [
    ["result", t("mk_result")],
    ["half", t("mk_half")],
    ["goals", t("mk_goals")],
    ["handicap", t("mk_handicap")],
  ];

  return (
    <section className="card">
      <h2 className="sec-title">📊 {t("mk_title")}</h2>
      <div className="tabs" role="tablist" style={{ marginTop: 0 }}>
        {tabs.map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={`tab ${tab === k ? "on" : ""}`} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>

      {tab === "result" && (
        <div className="grid2">
          <div className="subcard">
            <div className="label" style={{ marginBottom: 8 }}>{t("mk_dc")}</div>
            {row(`${H} ${t("mk_or")} ${t("draw").toLowerCase()} (1X)`, m.doubleChance["1X"])}
            {row(`${H} ${t("mk_or")} ${A} (12)`, m.doubleChance["12"])}
            {row(`${t("draw")} ${t("mk_or")} ${A} (X2)`, m.doubleChance.X2)}
          </div>
          <div className="subcard">
            <div className="label" style={{ marginBottom: 8 }}>{t("mk_dnb")}</div>
            {row(H, m.drawNoBet.home, "dnb-h")}
            {row(A, m.drawNoBet.away, "dnb-a")}
            <p className="faint" style={{ fontSize: 11.5, margin: "6px 0 0" }}>{t("mk_dnbNote")}</p>
          </div>
        </div>
      )}

      {tab === "half" && (
        <div className="grid2">
          <div className="subcard">
            <div className="label" style={{ marginBottom: 8 }}>{t("mk_ht")}</div>
            {row(H, m.halfTime.home, "ht-h")}
            {row(t("draw"), m.halfTime.draw, "ht-d")}
            {row(A, m.halfTime.away, "ht-a")}
            <div className="label" style={{ margin: "12px 0 6px" }}>{t("mk_htScore")}</div>
            {m.halfTimeScores.map((s) => row(s.s.replace("-", " - "), s.p, `hts-${s.s}`))}
          </div>
          <div className="subcard">
            <div className="label" style={{ marginBottom: 8 }}>{t("mk_htft")}</div>
            {m.htft.slice(0, 5).map((x) => row(`${x.k} · ${side(x.k.split("/")[0])} / ${side(x.k.split("/")[1])}`, x.p, `htft-${x.k}`))}
            <div className="label" style={{ margin: "12px 0 6px" }}>{t("mk_halves")}</div>
            {row(t("mk_h1over", { n: dec(0.5) }), m.halves.firstOver05)}
            {row(t("mk_h2over", { n: dec(0.5) }), m.halves.secondOver05)}
            {row(t("mk_h1over", { n: dec(1.5) }), m.halves.firstOver15)}
            {row(t("mk_h2over", { n: dec(1.5) }), m.halves.secondOver15)}
            {row(t("mk_mostSecond"), m.halves.most.second)}
          </div>
        </div>
      )}

      {tab === "goals" && (
        <div className="grid2">
          <div className="subcard">
            <div className="label" style={{ marginBottom: 8 }}>{t("mk_exact")}</div>
            {m.exactGoals.map((p, i) => row(i === 5 ? t("mk_goalsN", { n: "5+" }) : t("mk_goalsN", { n: i }), p, `eg-${i}`))}
          </div>
          <div className="subcard">
            <div className="label" style={{ marginBottom: 8 }}>{t("mk_cs")}</div>
            {row(H, m.cleanSheet.home, "cs-h")}
            {row(A, m.cleanSheet.away, "cs-a")}
            <div className="label" style={{ margin: "12px 0 6px" }}>{t("mk_teamGoals")}</div>
            {row(`${H} ${t("mk_scores")}`, m.teamGoals.home.o05, "tg-h1")}
            {row(`${H} ${t("over", { n: dec(1.5) })}`, m.teamGoals.home.o15, "tg-h2")}
            {row(`${A} ${t("mk_scores")}`, m.teamGoals.away.o05, "tg-a1")}
            {row(`${A} ${t("over", { n: dec(1.5) })}`, m.teamGoals.away.o15, "tg-a2")}
          </div>
        </div>
      )}

      {tab === "handicap" && (
        <div className="grid2">
          <div className="subcard">
            <div className="label" style={{ marginBottom: 8 }}>{t("mk_ah")} · {H}</div>
            {m.asianHandicap.map((h) => (
              <div className="kv" key={h.line}>
                <span className="num">{sgn(h.line) === "0" ? "0" : (h.line > 0 ? "+" : "") + dec(h.line)}</span>
                <b className="num">{pct(h.win)}%{h.push > 0.0005 ? <small className="faint"> · {t("mk_push")} {pct(h.push)}%</small> : null}</b>
              </div>
            ))}
            <p className="faint" style={{ fontSize: 11.5, margin: "6px 0 0" }}>{t("mk_ahNote")}</p>
          </div>
          <div className="subcard">
            <div className="label" style={{ marginBottom: 8 }}>{t("mk_eh")}</div>
            {m.euroHandicap.map((h) => (
              <div className="kv" key={h.line}>
                <span className="num">{H} {sgn(h.line)}</span>
                <b className="num" style={{ fontSize: 12.5 }}>1 {pct(h.home)}% · X {pct(h.draw)}% · 2 {pct(h.away)}%</b>
              </div>
            ))}
          </div>
        </div>
      )}
      <p className="faint" style={{ fontSize: 11.5, margin: "10px 0 0" }}>{t("mk_note")}</p>
    </section>
  );
}
