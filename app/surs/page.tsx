"use client";
import { useApp } from "@/components/App";
import { fmtTime } from "@/components/format";
import { RelCard, RelLiveList, RelLock, RelLockedRow, useRelData } from "@/components/Reliability";
import { LOCALE_TAG } from "@/lib/locale";
import { REL } from "@/lib/reliability";

/** The safest matches of the day: ranked by the reliability index. Subscribers only. */
export default function SafestPage() {
  const app = useApp();
  const { t, locale } = app;
  const data = useRelData();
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
          {!data.free && data.freeDone && (
            <div className="rfree">
              <p className="rfree-tag">🎁 {t("rel_freeTitle")}</p>
              <p className="muted" style={{ fontSize: 13.5, margin: "4px 0 10px" }}>
                {t("rel_freeDone", { m: `${data.freeDone.home.name} – ${data.freeDone.away.name}` })}
              </p>
              <button className="btn primary sm" style={{ marginBottom: 14 }} onClick={() => app.openModal({ kind: "plans" })}>🔓 {t("rel_unlock")}</button>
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
