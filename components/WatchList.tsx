"use client";
import { useEffect, useState } from "react";
import { useApp } from "./App";
import { CompBadge, Crest } from "./Crest";
import { compLabel, fmtTime } from "./format";
import { LOCALE_TAG, pct } from "@/lib/i18n";
import type { WatchOut } from "@/lib/service";
import type { WatchTag } from "@/lib/watch";
import { ValueBadge, useValueBadges } from "./ValueBets";
import { RelBadge, useRelScores } from "./Reliability";
import { phaseOf } from "@/lib/phase";

type Data = { day: string | null; matches: WatchOut[]; scanned: number; locked: boolean };
const ICON: Record<WatchTag["kind"], string> = { attack: "🔥", goals: "⚽", tight: "🔒", leaky: "🧱", value: "💎" };

/** Matches to watch today: the matches our statistics flag, with the reason for each. */
export function WatchList({ onPick }: { onPick: (homeId: string, awayId: string) => void }) {
  const app = useApp();
  const { t, locale } = app;
  const [data, setData] = useState<Data | null>(null);
  const badges = useValueBadges();
  const rel = useRelScores();
  // Downloaded again when the app comes back to the screen and every 5 minutes while it
  // stays open: finished matches leave, started ones turn "in progress".
  useEffect(() => {
    let alive = true;
    let last = 0;
    const pull = () => {
      last = Date.now();
      fetch("/api/watch", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => alive && setData(j ?? { day: null, matches: [], scanned: 0, locked: true }), () => alive && setData((d) => d ?? { day: null, matches: [], scanned: 0, locked: true }));
    };
    pull();
    const onShow = () => { if (document.visibilityState === "visible" && Date.now() - last > 60e3) pull(); };
    document.addEventListener("visibilitychange", onShow);
    const timer = setInterval(() => { if (document.visibilityState === "visible") pull(); }, 5 * 60e3);
    return () => { alive = false; document.removeEventListener("visibilitychange", onShow); clearInterval(timer); };
  }, [app.plan, app.user]);
  // Also cut on the phone: what kicked off or ended since the server answered.
  const now = Date.now();
  const shown = (data?.matches ?? [])
    .filter((m) => phaseOf(m.fixture, now) !== "over")
    .map((m) => (phaseOf(m.fixture, now) === "live" ? { ...m, live: true, tags: m.tags.filter((x) => x.kind !== "value") } : m))
    .sort((a, b) => Number(!!b.live) - Number(!!a.live) || (a.fixture.date < b.fixture.date ? -1 : 1));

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
      ) : !shown.length ? (
        <p className="muted">{t("wl_none")}</p>
      ) : (
        <>
          <p className="muted" style={{ fontSize: 12.5, margin: "0 0 4px" }}>{t("wl_sub", { n: shown.filter((m) => !m.live).length, s: data.scanned })}</p>
          {shown.map((m) => {
            const started = !!m.live;
            return (
              <button key={m.fixture.id} className={`wk${started ? " is-live" : ""}`} onClick={() => onPick(m.home.id, m.away.id)}>
                <div className="top"><Crest team={m.home} size={18} /><span>{m.home.name}</span><span className="vsx">vs</span><span>{m.away.name}</span><Crest team={m.away} size={18} /><span className="badges">{started ? <span className="live-tag"><span className="live-dot" aria-hidden="true" />{t("wl_live")}</span> : <><RelBadge score={rel[m.fixture.id]} /><ValueBadge bet={badges[m.fixture.id]} /></>}</span></div>
                <div className="wtags">
                  {m.tags.map((tag, i) => (
                    <span key={i} className={`wtag ${tag.kind}${tag.kind === "value" && data.locked ? " locked" : ""}`}>{ICON[tag.kind]} {label(tag, m)}</span>
                  ))}
                </div>
                <div className="meta num">
                  <span><CompBadge comp={m.comp} size={14} /> {compLabel(locale, m.comp)} · {started ? `${t("wl_live")} · ${fmtTime(locale, m.fixture.date)}` : fmtTime(locale, m.fixture.date)}</span>
                  <span>1 {pct(m.pr[0])}% · N {pct(m.pr[1])}% · 2 {pct(m.pr[2])}%</span>
                </div>
              </button>
            );
          })}
          {data.locked && shown.some((m) => m.tags.some((x) => x.kind === "value")) && (
            <button className="btn sm" style={{ marginTop: 10 }} onClick={() => app.openModal({ kind: "plans" })}>💎 {t("wl_unlock")}</button>
          )}
        </>
      )}
    </section>
  );
}
