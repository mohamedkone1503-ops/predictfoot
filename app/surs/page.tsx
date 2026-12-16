"use client";
import { useState } from "react";
import { useApp } from "@/components/App";
import { fmtTime } from "@/components/format";
import { RelCard, RelLiveList, RelLock, RelLockedRow, useRelData } from "@/components/Reliability";
import { LOCALE_TAG } from "@/lib/locale";
import { REL } from "@/lib/reliability";

/** The safest matches of the day: ranked by the reliability index. Subscribers only. */
export default function SafestPage() {
  const { t, locale } = useApp();
  const [day, setDay] = useState<string | null>(null);
  const data = useRelData(day);
  const paris = (t: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date(t));
  const tabLabel = (d: string) =>
    d === paris(Date.now()) ? t("rel_today") : d === paris(Date.now() + 864e5) ? t("rel_tomorrow") : new Date(`${d}T12:00:00Z`).toLocaleDateString(LOCALE_TAG[locale], { weekday: "short", day: "numeric" });
  const days = data?.days ?? [];
  const dayLabel = data?.day ? new Date(`${data.day}T12:00:00Z`).toLocaleDateString(LOCALE_TAG[locale], { weekday: "long", day: "numeric", month: "long" }) : "";

  return (
    <div className="col value-page safe-page">
      <header className="page-head">
        <h1>🛡️ {t("rel_title")} <span className="pill new">{t("new")}</span></h1>
        <p>{t("rel_sub")}</p>
      </header>

      <section className="card vexplain">
        <p>{t("rel_what")}</p>
        <div className="rlegend" aria-hidden="true">
          <span className="top"><b>{REL.levels.top}+</b>{t("rel_l_top")}</span>
          <span className="solid"><b>{REL.levels.solid}+</b>{t("rel_l_solid")}</span>
          <span className="medium"><b>{REL.levels.medium}+</b>{t("rel_l_medium")}</span>
          <span className="fragile"><b>&lt;{REL.levels.medium}</b>{t("rel_l_fragile")}</span>
        </div>
      </section>

      <section className="card" style={{ marginTop: 14 }}>
        <h2 className="sec-title">
          📋 {t("rel_markets")}{dayLabel ? ` · ${dayLabel}` : ""}
          {data && <small>{t("rel_updated", { t: fmtTime(locale, data.at) })}</small>}
        </h2>
        {days.length > 1 && (
          <div className="chipsel day-tabs" role="tablist" aria-label={t("rel_days")}>
            {days.map((d) => (
              <button key={d} role="tab" aria-selected={data?.day === d} className={data?.day === d ? "on" : ""} onClick={() => setDay(d)}>
                {tabLabel(d)}
              </button>
            ))}
          </div>
        )}
        {data === undefined ? (
          <div className="vskel"><i /><i /><i /></div>
        ) : !data ? (
          <p className="muted">{t("rel_none")}</p>
        ) : data.locked ? (
          <>
          {data.free && (
            <div className="rfree">
              <p className="rfree-tag">🎁 {t("rel_freeTitle")}</p>
              <div className="vlist"><RelCard m={data.free} rank={1} /></div>
              <p className="faint" style={{ fontSize: 12.5, margin: "8px 0 14px" }}>{t("rel_freeNext")}</p>
            </div>
          )}
          <div className="lock-wrap" style={{ minHeight: 320 }}>
            <div className="vlist blurred" inert>
              {(data.teaser?.length ? data.teaser : []).filter((m) => m.fixture.id !== data.free?.fixture.id).slice(0, 4).map((m) => <RelLockedRow key={m.fixture.id} m={m} />)}
              {!data.teaser?.length && <div className="vskel"><i /><i /></div>}
            </div>
            <RelLock n={data.count ?? 0} />
          </div>
          </>
        ) : !data.matches.length ? (
          <div className="empty"><b>⏳</b><p>{t("rel_none")}</p></div>
        ) : (
          <>
            <p className="muted" style={{ fontSize: 12.5, margin: "0 0 10px" }}>{t("rel_scan", { n: data.matches.length, s: data.scanned })}</p>
            <div className="vlist">
              {data.matches.map((m, i) => <RelCard key={m.fixture.id} m={m} rank={i + 1} />)}
            </div>
          </>
        )}
        {data && <RelLiveList list={data.live ?? []} />}
      </section>

      <section className="card" style={{ marginTop: 14 }}>
        <h2 className="sec-title">🧮 {t("rel_how")}</h2>
        <ol className="vhow">
          <li>{t("rel_how1")}</li>
          <li>{t("rel_how2")}</li>
          <li>{t("rel_how3")}</li>
          <li>{t("rel_how4")}</li>
          <li>{t("rel_how5")}</li>
        </ol>
        <p className="vwarn">ℹ️ {t("rel_absent")}</p>
        <p className="vwarn">⚠️ {t("rel_warn")}</p>
      </section>
    </div>
  );
}
