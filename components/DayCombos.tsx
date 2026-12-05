"use client";
import { useEffect, useState } from "react";
import { useApp } from "./App";
import { keepFresh, notStarted } from "./fresh";
import { CompBadge, Crest } from "./Crest";
import { Icon } from "./icons";
import { ShareButton } from "./ShareButton";
import { Confetti } from "./Confetti";
import { compLabel, fmtTime } from "./format";
import { LOCALE_TAG, pct } from "@/lib/locale";
import { PLANS } from "@/lib/plans";
import type { DayComboOut } from "@/lib/service";

const NAMES = ["🛡️", "🎯", "🔥"];

/** The safest combos of the day, across several matches. Subscribers only; others see a blurred decoy. */
export function DayCombos({ onPick }: { onPick: (homeId: string, awayId: string) => void }) {
  const app = useApp();
  const { t, locale } = app;
  const paid = PLANS[app.plan].full;
  const [data, setData] = useState<DayComboOut[] | null>(null);
  const [day, setDay] = useState<string | null>(null);
  useEffect(() => {
    // Free users never download the real combos: they only see the decoy below.
    if (!paid) return;
    let alive = true;
    const stop = keepFresh(() =>
      fetch("/api/combos/day", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : { combos: [] }))
        .then((j) => { if (alive) { setData(j.combos ?? []); setDay(j.day ?? null); } }, () => alive && setData((d) => d ?? [])),
    );
    return () => { alive = false; stop(); };
  }, [paid]);
  // A combo with a match that has kicked off can no longer be played as a whole: hide it
  // until the next download rebuilds the combos from the matches still to come.
  const combos = data?.filter((c) => c.legs.every((l) => notStarted(c.matches[l.matchId].fixture))) ?? null;
  const odds = (x: number) => x.toLocaleString(LOCALE_TAG[locale], { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  // The day is a Paris calendar date; noon UTC keeps it on the same date everywhere.
  const dayLabel = day ? new Date(`${day}T12:00:00Z`).toLocaleDateString(LOCALE_TAG[locale], { weekday: "long", day: "numeric", month: "long" }) : t("dc_sub");
  const title = <h2 className="sec-title">🎟️ {t("dc_title")}<small>{dayLabel}</small></h2>;

  if (!paid) {
    const fake = [2, 3, 4].map((n, i) => (
      <div className="subcard" key={n}>
        <div className="row" style={{ justifyContent: "space-between" }}><b>{NAMES[i]} {t("dc_size", { n })}</b><b className="num">{[78, 66, 54][i]}% · {t("cb_fair")} {["1,28", "1,52", "1,85"][i]}</b></div>
        {Array.from({ length: n }, (_, k) => <div className="kv" key={k}><span>{t("dc_fakeLeg")}</span><span className="num faint">8{k}%</span></div>)}
      </div>
    ));
    return (
      <section className="card" style={{ marginTop: 14 }}>
        {title}
        <div className="lock-wrap">
          <div className="blurred col" aria-hidden="true" inert style={{ gap: 10 }}>{fake}</div>
          <div className="lock-over">
            <div className="lock-box">
              <div style={{ color: "var(--accent-2)" }}>{Icon.lock()}</div>
              <h3>{t("dc_lockTitle")}</h3>
              <p className="muted" style={{ fontSize: 13 }}>{t("dc_lockText")}</p>
              <button className="btn primary" onClick={() => app.openModal({ kind: "plans" })}>🔓 {t("lockBtn")}</button>
            </div>
          </div>
        </div>
      </section>
    );
  }

  if (!combos) return <section className="card" style={{ marginTop: 14 }}>{title}<p className="muted">…</p></section>;
  if (!combos.length) return <section className="card" style={{ marginTop: 14 }}>{title}<p className="muted">{t("dc_none")}</p></section>;
  return (
    <section className="card" style={{ marginTop: 14, position: "relative" }}>
      {title}
      {combos[0] && combos[0].p > 0.75 && <Confetti id={`combo-${day}`} />}
      <div className="col" style={{ gap: 10 }}>
        {combos.map((c, i) => (
          <div className="subcard" key={c.size}>
            <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline", gap: 8 }}>
              <b>{NAMES[i] ?? "🎟️"} {t("dc_size", { n: c.size })}</b>
              <span className="num" style={{ fontSize: 13 }}><b>{pct(c.p)}%</b> <span className="faint">· {t("cb_fair")} {odds(c.fair)}</span></span>
            </div>
            {c.legs.map((l) => {
              const m = c.matches[l.matchId];
              return (
                <button key={l.matchId} className="kv" style={{ width: "100%", background: "none", border: 0, color: "inherit", textAlign: "left", cursor: "pointer", padding: "6px 0" }} onClick={() => onPick(m.home.id, m.away.id)}>
                  <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                    <span className="row" style={{ gap: 6 }}><Crest team={m.home} size={16} />{m.home.name} – {m.away.name}<Crest team={m.away} size={16} /></span>
                    <small className="faint"><CompBadge comp={m.comp} size={14} /> {compLabel(locale, m.comp)} · {fmtTime(locale, m.fixture.date)} · <b style={{ color: "var(--fg)" }}>{t(`cb_${l.key}`, { h: m.home.name, a: m.away.name })}</b></small>
                  </span>
                  <span className="num faint">{pct(l.p)}%</span>
                </button>
              );
            })}
            <ShareButton
              compact
              combo={{
                k: "day",
                p: Math.round(c.p * 1000) / 10,
                fair: c.fair,
                legs: c.legs.map((l) => {
                  const m = c.matches[l.matchId];
                  return { l: t(`cb_${l.key}`, { h: m.home.name, a: m.away.name }), m: `${m.home.name} – ${m.away.name}`, p: Math.round(l.p * 100) };
                }),
              }}
            />
          </div>
        ))}
      </div>
      <p className="faint" style={{ fontSize: 11.5, margin: "10px 0 0" }}>{t("dc_note")}</p>
    </section>
  );
}
