"use client";
import { useEffect, useState } from "react";
import { useApp } from "./App";
import { Crest } from "./Crest";
import { fmtDate, fmtTime } from "./format";
import { phaseOf } from "@/lib/phase";
import { keepFresh } from "./fresh";
import type { Popular } from "@/lib/popular";

/** Matches the most members analysed (real counts). Hidden while there is nothing to show. */
export function PopularList({ onPick }: { onPick: (homeId: string, awayId: string) => void }) {
  const { t, locale } = useApp();
  const [list, setList] = useState<Popular[]>([]);
  useEffect(() => {
    let alive = true;
    const stop = keepFresh(() =>
      fetch("/api/popular", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => alive && Array.isArray(j?.matches) && setList(j.matches), () => null),
    );
    return () => { alive = false; stop(); };
  }, []);
  const now = Date.now();
  const shown = list.filter((m) => phaseOf({ date: m.kickoff, hs: null, as: null }, now) !== "over");
  if (!shown.length) return null;
  return (
    <section className="card" style={{ marginTop: 14 }}>
      <h2 className="sec-title">🔥 {t("pop_title")}</h2>
      {shown.map((m) => {
        const live = phaseOf({ date: m.kickoff, hs: null, as: null }, now) === "live";
        return (
          <button key={m.fixture_id} className={`wk${live ? " is-live" : ""}`} onClick={() => onPick(m.home_id, m.away_id)}>
            <div className="top">
              <Crest team={{ id: m.home_id, name: m.home_name, crestUrl: m.home_crest }} size={18} />
              <span>{m.home_name}</span><span className="vsx">vs</span><span>{m.away_name}</span>
              <Crest team={{ id: m.away_id, name: m.away_name, crestUrl: m.away_crest }} size={18} />
            </div>
            <div className="meta num">
              <span>{live ? t("wl_live") : `${fmtDate(locale, m.kickoff, { weekday: "short", day: "numeric" })} · ${fmtTime(locale, m.kickoff)}`}</span>
              <span>👥 {t("pop_views", { n: m.views })}</span>
            </div>
          </button>
        );
      })}
    </section>
  );
}
