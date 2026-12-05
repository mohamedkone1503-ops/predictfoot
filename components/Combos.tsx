"use client";
import { useMemo } from "react";
import { useApp } from "./App";
import { LOCALE_TAG, pct } from "@/lib/locale";
import { suggestCombos } from "@/lib/combos";
import type { Prediction } from "@/lib/engine";

const ICON = { safe: "🛡️", balanced: "⚖️", bold: "🚀" } as const;

/** Suggested same-match combos, with their exact joint chance and fair odds. */
export function Combos({ P, notes }: { P: Prediction; notes?: string[] }) {
  const { t, locale } = useApp();
  const combos = useMemo(() => suggestCombos(P.lh, P.la), [P.lh, P.la]);
  if (!combos.length) return null;
  const odds = (x: number) => x.toLocaleString(LOCALE_TAG[locale], { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return (
    <section className="card">
      <h2 className="sec-title">🎟️ {t("cb_title")}</h2>
      <div className="col" style={{ gap: 10 }}>
        {combos.map((c, i) => (
          <div className="subcard" key={c.profile}>
            <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline", gap: 8 }}>
              <b>{ICON[c.profile]} {t(`cb_${c.profile}`)}</b>
              <span className="num" style={{ fontSize: 13 }}>
                <b>{pct(c.p)}%</b> <span className="faint">· {t("cb_fair")} {odds(c.fair)}</span>
              </span>
            </div>
            <div style={{ marginTop: 8 }}>
              {c.legs.map((l) => (
                <div className="kv" key={l.key}>
                  <span>{t(`cb_${l.key}`, { h: P.home.name, a: P.away.name })}</span>
                  <span className="num faint">{pct(l.p)}%</span>
                </div>
              ))}
            </div>
            {notes?.[i] && <p className="prose" style={{ margin: "8px 0 0", fontSize: 13.5 }}>{notes[i]}</p>}
          </div>
        ))}
      </div>
      <p className="faint" style={{ fontSize: 11.5, margin: "10px 0 0" }}>{t("cb_note")}</p>
    </section>
  );
}
