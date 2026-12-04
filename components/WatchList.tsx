"use client";
import { useEffect, useState } from "react";
import { useApp } from "./App";
import { CompBadge, Crest } from "./Crest";
import { compLabel, fmtTime } from "./format";
import { LOCALE_TAG, pct } from "@/lib/locale";
import type { WatchOut } from "@/lib/service";
import type { WatchTag } from "@/lib/watch";
import { ValueBadge, useValueBadges } from "./ValueBets";
import { RelBadge, useRelScores } from "./Reliability";

type Data = { day: string | null; matches: WatchOut[]; scanned: number; locked: boolean };
const ICON: Record<WatchTag["kind"], string> = { attack: "🔥", goals: "⚽", tight: "🔒", leaky: "🧱", value: "💎" };

/** Matches to watch today: the matches our statistics flag, with the reason for each. */
export function WatchList({ onPick }: { onPick: (homeId: string, awayId: string) => void }) {
  const app = useApp();
  const { t, locale } = app;
  const [data, setData] = useState<Data | null>(null);
  const badges = useValueBadges();
  const rel = useRelScores();
  useEffect(() => {
    fetch("/api/watch").then((r) => (r.ok ? r.json() : null)).then((j) => setData(j ?? { day: null, matches: [], scanned: 0, locked: true }), () => setData({ day: null, matches: [], scanned: 0, locked: true }));
  }, [app.plan, app.user]);

  const label = (tag: WatchTag, m: WatchOut) => {
    const team = tag.side === "home" ? m.home.name : tag.side === "away" ? m.away.name : "";
    const num = (x: number) => x.toLocaleString(LOCALE_TAG[locale], { maximumFractionDigits: 1 });
    switch (tag.kind) {
      case "attack": return t("wl_attack", { t: team, n: num(tag.value) });
      case "leaky": return t("wl_leaky", { t: team, n: num(tag.value) });
      case "goals": return t("wl_goals", { p: pct(tag.value) });
      case "tight": return t("wl_tight", { p: pct(tag.value) });
      case "value": {
        if (tag.model == null || tag.market == null || tag.pick == null) return t("wl_valueLocked");
        const side = tag.pick === 0 ? m.home.name : tag.pick === 2 ? m.away.name : t("draw");
        return t("wl_value", { s: side, m: pct(tag.model), b: pct(tag.market) });
      }
    }
  };
  const dayLabel = data?.day ? new Date(`${data.day}T12:00:00Z`).toLocaleDateString(LOCALE_TAG[locale], { weekday: "long", day: "numeric", month: "long" }) : "";

  return (
    <section className="card watch" style={{ marginTop: 14 }}>
      <h2 className="sec-title">👀 {t("wl_title")}<small>{dayLabel}</small></h2>
      {!data ? (
        <p className="muted">…</p>
      ) : !data.matches.length ? (
        <p className="muted">{t("wl_none")}</p>
      ) : (
        <>
          <p className="muted" style={{ fontSize: 12.5, margin: "0 0 4px" }}>{t("wl_sub", { n: data.matches.length, s: data.scanned })}</p>
          {data.matches.map((m) => {
            const started = Date.parse(m.fixture.date) <= Date.now();
            return (
              <button key={m.fixture.id} className="wk" onClick={() => onPick(m.home.id, m.away.id)}>
                <div className="top"><Crest team={m.home} size={18} /><span>{m.home.name}</span><span className="vsx">vs</span><span>{m.away.name}</span><Crest team={m.away} size={18} /><span className="badges"><RelBadge score={rel[m.fixture.id]} /><ValueBadge bet={badges[m.fixture.id]} /></span></div>
                <div className="wtags">
                  {m.tags.map((tag, i) => (
                    <span key={i} className={`wtag ${tag.kind}${tag.kind === "value" && data.locked ? " locked" : ""}`}>{ICON[tag.kind]} {label(tag, m)}</span>
                  ))}
                </div>
                <div className="meta num">
                  <span><CompBadge comp={m.comp} size={14} /> {compLabel(locale, m.comp)} · {started ? (m.fixture.hs != null ? `${m.fixture.hs}-${m.fixture.as}` : t("wl_live")) : fmtTime(locale, m.fixture.date)}</span>
                  <span>1 {pct(m.pr[0])}% · N {pct(m.pr[1])}% · 2 {pct(m.pr[2])}%</span>
                </div>
              </button>
            );
          })}
          {data.locked && data.matches.some((m) => m.tags.some((x) => x.kind === "value")) && (
            <button className="btn sm" style={{ marginTop: 10 }} onClick={() => app.openModal({ kind: "plans" })}>💎 {t("wl_unlock")}</button>
          )}
        </>
      )}
    </section>
  );
}
