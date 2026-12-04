"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useApp, type HistoryItem } from "@/components/App";
import { Crest } from "@/components/Crest";
import { NeedLogin } from "@/components/Shell";
import { fmtDate, fmtTime } from "@/components/format";
import { pct } from "@/lib/locale";
import { histStats, pickOf, verdictOf, type HistRow, type HistStats } from "@/lib/history";
import type { Team } from "@/lib/types";

type Rate = { hits: number; total: number };
type Model = { days: number; matches: number; winner: Rate; goals: Rate; safe: Rate } | null;
/** A row as the page gets it: the numbers of a preview are not sent. */
type Row = Omit<HistRow, "p_home" | "p_draw" | "p_away" | "over25" | "top_score"> & {
  p_home: number | null;
  p_draw: number | null;
  p_away: number | null;
  over25: number | null;
  top_score: string | null;
  localId?: string;
};

/** Demo mode: the analyses kept in the browser, in the same shape as the server's. */
function fromLocal(h: HistoryItem[], scores: Record<string, [number, number]>): Row[] {
  return h
    .filter((x) => x.prediction.fixture && !x.prediction.finished)
    .map(({ prediction: P, full }) => {
      const f = P.fixture!;
      const s = scores[f.id];
      return {
        id: P.id,
        localId: P.id,
        created_at: P.created,
        fixture_id: f.id,
        comp_id: f.compId,
        kickoff: f.date,
        home_id: P.home.id,
        away_id: P.away.id,
        home_name: P.home.name,
        away_name: P.away.name,
        home_crest: P.home.crestUrl ?? null,
        away_crest: P.away.crestUrl ?? null,
        p_home: full ? P.pH : null,
        p_draw: full ? P.pD : null,
        p_away: full ? P.pA : null,
        over25: full ? P.over["2.5"] : null,
        top_score: full ? P.scores[0]?.s ?? null : null,
        full,
        result_hs: s ? s[0] : null,
        result_as: s ? s[1] : null,
      };
    });
}

const team = (id: string, name: string, crestUrl: string | null): Team => ({ id, name, crestUrl, country: "", compId: null });
const rate = (r: Rate) => (r.total ? Math.round((r.hits / r.total) * 100) : null);

export default function History() {
  const app = useApp();
  const { t, locale } = app;
  const [server, setServer] = useState<{ rows: Row[]; stats: HistStats } | null>(null);
  const [model, setModel] = useState<Model>(null);
  const [scores, setScores] = useState<Record<string, [number, number]>>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!app.ready || !app.user) return;
    fetch("/api/history", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        setModel(j?.model ?? null);
        if (j?.mode === "server") setServer({ rows: j.rows ?? [], stats: j.stats });
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [app.ready, app.user]);

  // Demo mode: ask the server for the real scores of the matches kept in the browser.
  const localPending = useMemo(
    () => (server ? [] : app.history.filter((x) => x.prediction.fixture && !x.prediction.finished && Date.parse(x.prediction.fixture.date) < Date.now())),
    [server, app.history],
  );
  useEffect(() => {
    if (loading || server || !localPending.length) return;
    fetch("/api/history", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items: localPending.map((x) => ({ fixtureId: x.prediction.fixture!.id, compId: x.prediction.fixture!.compId })) }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => j?.scores && setScores(j.scores))
      .catch(() => {});
  }, [loading, server, localPending]);

  if (!app.ready) return null;
  if (!app.user) return <NeedLogin />;

  const rows: Row[] = server ? server.rows : fromLocal(app.history, scores);
  const stats: HistStats = server
    ? server.stats
    : histStats(rows.filter((r) => r.full && r.p_home != null).map((r) => r as HistRow));
  const now = Date.now();

  return (
    <div className="col">
      <header className="page-head"><h1>{t("h_title")}</h1><p>{t("h_sub2")}</p></header>

      {stats.finished > 0 && (
        <section className="card">
          <h2 className="sec-title">🎯 {t("h_mine")}<small>{t("h_mineSub", { n: stats.finished })}</small></h2>
          <div className="hstats">
            <div><b className="num">{Math.round((stats.winner / stats.finished) * 100)}%</b><span>{t("h_winner")}</span><small className="num">{stats.winner}/{stats.finished}</small></div>
            <div><b className="num">{Math.round((stats.goals / stats.finished) * 100)}%</b><span>{t("h_goals")}</span><small className="num">{stats.goals}/{stats.finished}</small></div>
            <div><b className="num">{stats.score}</b><span>{t("h_exact")}</span><small className="num">/{stats.finished}</small></div>
          </div>
        </section>
      )}

      {model && model.matches > 0 && (
        <section className="card" style={{ marginTop: 14 }}>
          <h2 className="sec-title">📊 {t("h_model")}<small>{t("h_modelSub", { d: model.days })}</small></h2>
          <div className="hstats">
            <div><b className="num">{rate(model.winner)}%</b><span>{t("h_winner")}</span><small className="num">{model.winner.hits}/{model.winner.total}</small></div>
            <div><b className="num">{rate(model.goals)}%</b><span>{t("h_goals")}</span><small className="num">{model.goals.hits}/{model.goals.total}</small></div>
            {model.safe.total > 0 && <div><b className="num">{rate(model.safe)}%</b><span>{t("h_safe")}</span><small className="num">{model.safe.hits}/{model.safe.total}</small></div>}
          </div>
          <p className="faint" style={{ fontSize: 11.5, margin: "10px 0 0" }}>{t("h_modelNote", { n: model.matches })}</p>
        </section>
      )}

      <section className="card" style={{ marginTop: 14 }}>
        <h2 className="sec-title">🗂️ {t("h_list")}<small>{rows.length ? t("h_count", { n: rows.length }) : ""}</small></h2>
        {loading && !rows.length ? (
          <p className="muted">…</p>
        ) : !rows.length ? (
          <div className="empty">
            <b>{t("h_empty")}</b>
            <p>{t("h_emptyText2")}</p>
            <Link className="btn primary" href="/app">{t("h_go")}</Link>
          </div>
        ) : (
          rows.map((r) => {
            const H = team(r.home_id, r.home_name, r.home_crest);
            const A = team(r.away_id, r.away_name, r.away_crest);
            const shown = r.p_home != null && r.p_draw != null && r.p_away != null;
            const pick = shown ? pickOf(r as HistRow) : null;
            const pickP = shown ? [r.p_home!, r.p_draw!, r.p_away!][pick!] : 0;
            const v = shown ? verdictOf(r as HistRow) : null;
            const played = r.result_hs != null && r.result_as != null;
            const pickLabel = pick === 0 ? t("h_pickWin", { t: r.home_name }) : pick === 2 ? t("h_pickWin", { t: r.away_name }) : t("draw");
            const href = r.localId && app.history.some((x) => x.prediction.id === r.localId) ? `/app?h=${r.localId}` : `/app?a=${encodeURIComponent(r.home_id)}&b=${encodeURIComponent(r.away_id)}`;
            return (
              <Link key={r.id} href={href} className="hrow" style={{ color: "inherit", textDecoration: "none" }}>
                <div className="hteams">
                  <Crest team={H} size={24} /><span className="t1">{r.home_name}</span>
                  <b className="num hscore">{played ? `${r.result_hs} - ${r.result_as}` : "vs"}</b>
                  <span className="t2">{r.away_name}</span><Crest team={A} size={24} />
                </div>
                <div className="hmeta">
                  <span className="faint num">{fmtDate(locale, r.kickoff, { day: "numeric", month: "short" })} · {fmtTime(locale, r.kickoff)}</span>
                  {shown ? (
                    <span>{t("h_pick")} : <b>{pickLabel}</b> <span className="num faint">{pct(pickP)}%</span> · {t("h_top")} <b className="num">{r.top_score}</b></span>
                  ) : (
                    <span className="faint">👁️ {t("h_preview")}</span>
                  )}
                  {played ? (
                    v?.winner ? <span className="hok">✅ {t("h_hit")}{v.score ? ` · ${t("h_hitExact")}` : ""}</span> : <span className="faint">{t("h_final")}</span>
                  ) : Date.parse(r.kickoff) > now ? (
                    <span className="faint">🕒 {t("h_soon")}</span>
                  ) : (
                    <span className="faint">⏳ {t("h_waiting")}</span>
                  )}
                </div>
              </Link>
            );
          })
        )}
      </section>
    </div>
  );
}
