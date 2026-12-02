"use client";
import Link from "next/link";
import { useApp } from "@/components/App";
import { Crest } from "@/components/Crest";
import { NeedLogin } from "@/components/Shell";
import { fmtDate } from "@/components/format";

export default function History() {
  const app = useApp();
  const { t, locale } = app;
  if (!app.ready) return null;
  if (!app.user) return <NeedLogin />;
  const h = app.history;
  return (
    <div className="col">
      <header className="page-head"><h1>{t("h_title")}</h1><p>{t("h_sub")}</p></header>
      {!h.length ? (
        <div className="card empty">
          <b>{t("h_empty")}</b>
          <p>{t("h_emptyText")}</p>
          <Link className="btn primary" href="/app">{t("h_go")}</Link>
        </div>
      ) : (
        <>
          {h.map(({ prediction: P, full }) => (
            <Link key={P.id} href={`/app?h=${P.id}`} className="hist-item" style={{ color: "inherit", textDecoration: "none" }}>
              <Crest team={P.home} size={30} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div><span className="t1">{P.home.name}</span> <span className="faint">vs</span> <span className="t2">{P.away.name}</span></div>
                <div className="faint" style={{ fontSize: 12 }}>
                  {fmtDate(locale, P.created, { day: "numeric", month: "short", year: "numeric" })} · {full ? `✅ ${t("h_full")}` : `👁️ ${t("h_preview")}`}
                </div>
              </div>
              <Crest team={P.away} size={30} />
            </Link>
          ))}
          <p style={{ textAlign: "center", marginTop: 16 }}>
            <button className="btn sm" onClick={() => app.clearHistory()}>{t("clear")}</button>
          </p>
        </>
      )}
    </div>
  );
}
