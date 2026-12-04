"use client";
import { useEffect, useState } from "react";
import { useApp } from "./App";
import { LOCALE_TAG, pct } from "@/lib/locale";
import type { Prediction } from "@/lib/engine";
import type { MatchProps, PlayerProp } from "@/lib/props";

type Tab = "scorers" | "assists" | "shots" | "cards" | "corners";

/**
 * Player and team prop markets. Loads only when the visitor has the full analysis
 * (`active`), because each new club costs data requests. Hidden when the data
 * source has no player statistics.
 */
export function PlayerMarkets({ P, active }: { P: Prediction; active: boolean }) {
  const { t, locale } = useApp();
  const [props, setProps] = useState<MatchProps | null | undefined>(undefined);
  const [tab, setTab] = useState<Tab>("scorers");
  const dec = (x: number) => x.toLocaleString(LOCALE_TAG[locale]);

  useEffect(() => {
    if (!active) return;
    const q = new URLSearchParams({ home: P.home.id, away: P.away.id, lh: P.lh.toFixed(3), la: P.la.toFixed(3) });
    let live = true;
    fetch(`/api/props?${q}`)
      .then((r) => (r.ok ? r.json() : { props: null }))
      .then((j) => live && setProps(j.props ?? null), () => live && setProps(null));
    return () => {
      live = false;
    };
  }, [active, P.home.id, P.away.id, P.lh, P.la]);

  if (!active || props === null) return null;
  if (props === undefined)
    return (
      <section className="card">
        <h2 className="sec-title">⚽ {t("pm_title")}</h2>
        <p className="muted" style={{ margin: 0 }}>{t("pm_loading")}</p>
      </section>
    );

  const team = (p: PlayerProp) => (p.side === "home" ? P.home.name : P.away.name);
  const list = (rows: PlayerProp[], k: "anytime" | "assist" | "shotOn" | "booked", extra?: (p: PlayerProp) => string) =>
    rows.length ? (
      rows.map((p) => (
        <div className="kv" key={`${p.side}-${p.name}`}>
          <span>
            {p.name} <small className="faint">· {team(p)}{extra ? ` · ${extra(p)}` : ""}</small>
          </span>
          <b className="num">{pct(p[k])}%</b>
        </div>
      ))
    ) : (
      <p className="muted" style={{ margin: 0 }}>{t("pm_none")}</p>
    );
  const overs = (rows: { line: number; p: number }[]) =>
    rows.map((r) => (
      <div className="kv" key={r.line}><span>{t("over", { n: dec(r.line) })}</span><b className="num">{pct(r.p)}%</b></div>
    ));

  const tabs: [Tab, string][] = [
    ["scorers", t("pm_scorers")],
    ["assists", t("pm_assists")],
    ["shots", t("pm_shots")],
    ["cards", t("pm_cards")],
  ];
  if (props.corners) tabs.push(["corners", t("pm_corners")]);

  return (
    <section className="card">
      <h2 className="sec-title">⚽ {t("pm_title")}</h2>
      <div className="tabs" role="tablist" style={{ marginTop: 0 }}>
        {tabs.map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={`tab ${tab === k ? "on" : ""}`} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>
      {tab === "scorers" && (
        <div className="subcard">
          <div className="label" style={{ marginBottom: 8 }}>{t("pm_anytime")}</div>
          {list(props.scorers, "anytime", (p) => `${t("pm_first")} ${pct(p.first)}%`)}
        </div>
      )}
      {tab === "assists" && (
        <div className="subcard">
          <div className="label" style={{ marginBottom: 8 }}>{t("pm_assist")}</div>
          {list(props.assisters, "assist")}
        </div>
      )}
      {tab === "shots" && (
        <div className="grid2">
          <div className="subcard">
            <div className="label" style={{ marginBottom: 8 }}>{t("pm_shotPlayer")}</div>
            {list(props.shooters, "shotOn")}
          </div>
          <div className="subcard">
            <div className="label" style={{ marginBottom: 8 }}>{t("pm_shotTeam")}</div>
            <div className="kv"><span>{P.home.name}</span><b className="num">{dec(Math.round(props.shotsOn.home * 10) / 10)}</b></div>
            <div className="kv"><span>{P.away.name}</span><b className="num">{dec(Math.round(props.shotsOn.away * 10) / 10)}</b></div>
            <div className="label" style={{ margin: "12px 0 6px" }}>{t("pm_total")}</div>
            {overs(props.shotsOn.over)}
          </div>
        </div>
      )}
      {tab === "cards" && (
        <div className="grid2">
          <div className="subcard">
            <div className="label" style={{ marginBottom: 8 }}>{t("pm_booked")}</div>
            {list(props.booked, "booked")}
          </div>
          {props.cards && (
            <div className="subcard">
              <div className="label" style={{ marginBottom: 8 }}>{t("pm_cardsTotal", { n: dec(Math.round(props.cards.expected * 10) / 10) })}</div>
              {overs(props.cards.over)}
            </div>
          )}
        </div>
      )}
      {tab === "corners" && props.corners && (
        <div className="subcard">
          <div className="kv"><span>{P.home.name}</span><b className="num">{dec(Math.round(props.corners.home * 10) / 10)}</b></div>
          <div className="kv"><span>{P.away.name}</span><b className="num">{dec(Math.round(props.corners.away * 10) / 10)}</b></div>
          <div className="label" style={{ margin: "12px 0 6px" }}>{t("pm_total")}</div>
          {overs(props.corners.over)}
        </div>
      )}
      <p className="faint" style={{ fontSize: 11.5, margin: "10px 0 0" }}>{t("pm_note")}</p>
    </section>
  );
}
