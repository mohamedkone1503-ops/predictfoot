"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useApp } from "@/components/App";
import { fmtDate, fmtTime } from "@/components/format";
import { relMarket } from "@/components/Reliability";
import type { PickRecord, PickRule } from "@/lib/pickLog";

/**
 * Public record of the picks: every pick frozen before kick-off (with its time), then marked
 * right or wrong. Nothing is removed, so anyone can check the success rate we show.
 */
export default function RecordPage() {
  const { t, locale } = useApp();
  const [rule, setRule] = useState<PickRule>("select90");
  const [data, setData] = useState<PickRecord | null | undefined>(undefined);

  useEffect(() => {
    setData(undefined);
    fetch(`/api/picks/record?rule=${rule}&days=30`)
      .then((r) => (r.ok ? r.json() : null))
      .then(setData)
      .catch(() => setData(null));
  }, [rule]);

  return (
    <div className="col value-page safe-page">
      <header className="page-head">
        <h1>📒 {t("pk_title")}</h1>
        <p>{t("pk_sub")}</p>
      </header>

      <div className="seg" role="tablist" style={{ marginBottom: 12 }}>
        {(["select90", "sure"] as PickRule[]).map((r) => (
          <button key={r} role="tab" aria-selected={rule === r} className={rule === r ? "on" : ""} onClick={() => setRule(r)}>
            {t(`pk_r_${r}`)}
          </button>
        ))}
      </div>

      <section className="card vexplain">
        <p>{t(`pk_rule_${rule}`)}</p>
      </section>

      <section className="card" style={{ marginTop: 14 }}>
        {data === undefined ? (
          <div className="vskel"><i /><i /><i /></div>
        ) : !data ? (
          <p className="muted">{t("pk_none")}</p>
        ) : (
          <>
            <h2 className="sec-title">
              {data.pct != null ? t("pk_rate", { pct: String(data.pct), h: String(data.hits), n: String(data.total), d: String(data.days) }) : t("pk_empty")}
              {data.pending > 0 && <small>{t("pk_pending", { n: String(data.pending) })}</small>}
            </h2>
            {data.since && <p className="muted">{t("pk_since", { d: fmtDate(locale, `${data.since}T12:00:00Z`) })}</p>}
            <ul className="bl-list" style={{ listStyle: "none", padding: 0, margin: "10px 0 0" }}>
              {data.picks.map((p, i) => (
                <li key={i} style={{ display: "flex", gap: 10, alignItems: "baseline", padding: "8px 0", borderTop: "1px solid var(--line, #e5e7eb)" }}>
                  <span aria-hidden="true">{p.hit == null ? "⏳" : p.hit ? "✅" : "❌"}</span>
                  <span style={{ flex: 1 }}>
                    <b>{p.home} - {p.away}</b>
                    {p.score && <> · {p.score}</>}
                    <br />
                    {p.market && p.p != null ? (
                      <span>{relMarket(t, p.market as Parameters<typeof relMarket>[1], p.home, p.away)} · {Math.round(p.p * 100)} %</span>
                    ) : (
                      <Link href="/pricing">🔒 {t("pk_locked")}</Link>
                    )}
                    <br />
                    <small className="muted">{t("pk_frozen", { d: fmtDate(locale, p.created_at), t: fmtTime(locale, p.created_at), k: fmtTime(locale, p.kickoff) })}</small>
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}
