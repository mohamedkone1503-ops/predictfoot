"use client";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useApp } from "@/components/App";
import { CompBadge, Crest } from "@/components/Crest";
import { FormDots } from "@/components/Result";
import { compLabel, fmtDate, fmtTime } from "@/components/format";
import { pct } from "@/lib/locale";
import { phaseOf } from "@/lib/phase";
import { PLANS } from "@/lib/plans";
import { BracketView } from "@/components/Bracket";
import { ValueBadge, useValueBadges } from "@/components/ValueBets";
import { RelBadge, useRelScores } from "@/components/Reliability";
import type { Bracket } from "@/lib/bracket";
import type { SimRow } from "@/lib/engine";
import type { Competition, Fixture, PlayerStat, StandingRow, Team } from "@/lib/types";

type Tab = "analysis" | "table" | "bracket" | "fixtures" | "players" | "teams";
interface Proj { sim: SimRow[]; runs: number }

export default function CompetitionPage() {
  const { id } = useParams<{ id: string }>();
  const app = useApp();
  const { t, locale } = app;
  const badges = useValueBadges();
  const rel = useRelScores();
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("table");
  const [comp, setComp] = useState<Competition | null>(null);
  const [teams, setTeams] = useState<Team[]>([]);
  const [table, setTable] = useState<StandingRow[] | null>(null);
  const [fixtures, setFixtures] = useState<Fixture[] | null>(null);
  const [players, setPlayers] = useState<{ list: PlayerStat[] | null; demo: boolean } | null>(null);
  const [proj, setProj] = useState<Proj | null>(null);
  const [projBusy, setProjBusy] = useState(false);
  const [bracket, setBracket] = useState<{ data: Bracket | null } | null>(null);
  const [fxSeg, setFxSeg] = useState<"upcoming" | "recent">("upcoming");
  const [plSeg, setPlSeg] = useState<"goals" | "assists">("goals");
  const [error, setError] = useState("");

  useEffect(() => {
    fetch(`/api/competitions/${id}/standings`)
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((j) => { setComp(j.comp); setTeams(j.teams); setTable(j.table); if (j.comp?.knockout) setTab("bracket"); })
      .catch(() => setError("Compétition introuvable."));
  }, [id]);
  useEffect(() => {
    if (tab === "fixtures" && !fixtures) fetch(`/api/competitions/${id}/fixtures`).then((r) => r.json()).then((j) => setFixtures(j.fixtures ?? []));
    if (tab === "bracket" && !bracket) fetch(`/api/competitions/${id}/bracket`).then((r) => (r.ok ? r.json() : { bracket: null })).then((j) => setBracket({ data: j.bracket ?? null })).catch(() => setBracket({ data: null }));
    if (tab === "players" && !players) fetch(`/api/competitions/${id}/top-players`).then((r) => r.json()).then((j) => setPlayers({ list: j.players, demo: j.demo }));
  }, [tab, id, fixtures, players, bracket]);

  const byId = useMemo(() => Object.fromEntries(teams.map((x) => [x.id, x])), [teams]);
  const premium = PLANS[app.plan].full && app.plan !== "starter";
  const runSim = () => {
    setProjBusy(true);
    fetch(`/api/competitions/${id}/projection`).then((r) => r.json()).then((j) => setProj(j)).finally(() => setProjBusy(false));
  };
  if (error) return <div className="col"><div className="card empty">{error} <Link href="/competitions">{t("back")}</Link></div></div>;
  if (!comp || !table) return <div className="col"><p className="muted">…</p></div>;

  const isCup = comp.type === "cup";
  const zone = (rank: number, n: number) => {
    if (isCup) return rank <= 8 ? "z-ucl" : rank <= 24 ? "z-po" : "z-rel";
    const z = comp.zones ?? { ucl: 4, uel: 2, rel: 3 };
    if (rank <= z.ucl) return "z-ucl";
    if (rank <= z.ucl + z.uel) return "z-uel";
    if (rank > n - z.rel) return "z-rel";
    return "";
  };
  const goAnalyze = (h: Team, a: Team) => router.push(`/app?a=${h.id}&b=${a.id}`);

  // A pure knockout cup has no table and no season to project.
  const tabs = ([
    ["analysis", t("t_analysis")],
    ["table", t("t_table"), table.length],
    ["bracket", t("bracket")],
    ["fixtures", t("t_fixtures")],
    ["players", t("t_players")],
    ["teams", t("t_teams"), teams.length],
  ] as [Tab, string, number?][]).filter(([k]) => (k !== "bracket" || comp.type === "cup") && (!comp.knockout || (k !== "analysis" && k !== "table")));

  return (
    <div className="col wide">
      <Link href="/competitions" className="linkbtn" style={{ fontSize: 13 }}>← {t("back")}</Link>
      <header className="row" style={{ gap: 14, marginTop: 12 }}>
        <CompBadge comp={comp} size={46} />
        <div><h1 style={{ fontSize: 24 }}>{comp.flag} {compLabel(locale, comp)}</h1><p className="muted" style={{ margin: 0 }}>{comp.country}</p></div>
      </header>
      <div className="tabs" role="tablist">
        {tabs.map(([k, l, c]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={`tab ${tab === k ? "on" : ""}`} onClick={() => setTab(k)}>
            {l}{c != null && <span className="c">{c}</span>}
          </button>
        ))}
      </div>

      {tab === "table" && (
        <>
          {isCup && <div className="label" style={{ marginBottom: 8 }}>{t("leaguePhase")}</div>}
          <div className="tbl-wrap">
            <table>
              <thead><tr><th>#</th><th className="team">{t("t_teams")}</th><th>{t("pld")}</th><th>{t("w")}</th><th>{t("d")}</th><th>{t("l")}</th><th>{t("gf")}</th><th>{t("ga")}</th><th>{t("gd")}</th><th>{t("pts")}</th><th>{t("form")}</th></tr></thead>
              <tbody>
                {table.map((r, i) => {
                  const tm = byId[r.teamId];
                  return (
                    <tr key={r.teamId} className={zone(i + 1, table.length)}>
                      <td>{i + 1}</td>
                      <td className="team"><div><Crest team={tm} size={20} />{tm?.name}</div></td>
                      <td>{r.p}</td><td>{r.w}</td><td>{r.d}</td><td>{r.l}</td><td>{r.gf}</td><td>{r.ga}</td><td>{r.gf - r.ga > 0 ? "+" : ""}{r.gf - r.ga}</td>
                      <td className="pts">{r.pts}</td>
                      <td><FormDots rs={r.form.slice(-5)} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="legend">
            {isCup ? (
              <><span><i style={{ background: "var(--accent)" }} />{t("z_r16")}</span><span><i style={{ background: "var(--draw)" }} />{t("z_po")}</span><span><i style={{ background: "var(--loss)" }} />{t("z_out")}</span></>
            ) : (
              <><span><i style={{ background: "var(--accent)" }} />{t("z_ucl")}</span><span><i style={{ background: "#a78bfa" }} />{t("z_uel")}</span><span><i style={{ background: "var(--loss)" }} />{t("z_rel")}</span></>
            )}
          </div>
        </>
      )}

      {tab === "bracket" && (
        !bracket ? <section className="card empty"><p className="muted">{t("bk_loading")}</p></section>
          : !bracket.data ? <section className="card empty"><p className="muted">{t("bk_none")}</p></section>
            : <BracketView data={bracket.data} byId={byId} premium={premium} onUnlock={() => app.openModal({ kind: "plans" })} />
      )}

      {tab === "fixtures" && (
        <section>
          <div className="seg">
            <button className={fxSeg === "upcoming" ? "on" : ""} onClick={() => setFxSeg("upcoming")}>{t("upcoming")}</button>
            <button className={fxSeg === "recent" ? "on" : ""} onClick={() => setFxSeg("recent")}>{t("recent")}</button>
          </div>
          {!fixtures ? <p className="muted">…</p> : (
            <div className="fx-list">
              {(fxSeg === "upcoming"
                ? fixtures.filter((f) => phaseOf(f) !== "over").sort((a, b) => (a.date < b.date ? -1 : 1))
                : fixtures.filter((f) => f.hs != null).sort((a, b) => (a.date < b.date ? 1 : -1))
              ).slice(0, 30).map((f) => {
                const H = byId[f.homeId];
                const A = byId[f.awayId];
                if (!H || !A) return null;
                const live = phaseOf(f) === "live";
                return (
                  <button key={f.id} className={`fx${live ? " is-live" : ""}`} onClick={() => goAnalyze(H, A)} title={t("analyzeArrow")}>
                    <span className="d num">{fmtDate(locale, f.date)}<br />{fmtTime(locale, f.date)}</span>
                    <span className="h"><span>{H.name}</span><Crest team={H} size={22} /></span>
                    <span className="x num">{f.hs != null ? <b style={{ color: "var(--fg)", fontSize: 13 }}>{f.hs} - {f.as}</b> : live ? <span className="live-tag"><span className="live-dot" aria-hidden="true" />{t("wl_live")}</span> : "VS"}</span>
                    <span className="a"><Crest team={A} size={22} /><span>{A.name}</span>{!live && <><RelBadge score={rel[f.id]} /><ValueBadge bet={badges[f.id]} /></>}</span>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      )}

      {tab === "players" && (
        <section className="card">
          <div className="seg">
            <button className={plSeg === "goals" ? "on" : ""} onClick={() => setPlSeg("goals")}>{t("scorers")}</button>
            <button className={plSeg === "assists" ? "on" : ""} onClick={() => setPlSeg("assists")}>{t("assists")}</button>
          </div>
          {players?.demo && <p><span className="demo-badge">{t("demo")} · {t("fictional")}</span></p>}
          {!players ? <p className="muted">…</p> : !players.list?.length ? <p className="muted">—</p> : (
            [...players.list]
              .sort((a, b) => (plSeg === "goals" ? b.goals - a.goals || b.assists - a.assists : b.assists - a.assists || b.goals - a.goals))
              .slice(0, 20)
              .map((p, i) => {
                const tm = byId[p.teamId];
                return (
                  <div className="player" key={p.name + i}>
                    <span className={`rank ${i < 3 ? "g" : ""}`}>{i + 1}</span>
                    {tm ? <Crest team={tm} size={26} /> : null}
                    <div><b>{p.name}</b><div className="faint" style={{ fontSize: 12 }}>{tm?.name ?? ""}{p.age ? ` · ${p.age} ${t("years")}` : ""}</div></div>
                    <div className="stat"><b className="num">{plSeg === "goals" ? p.goals : p.assists}</b><small>{plSeg === "goals" ? t("goals") : t("assistsU")}</small></div>
                  </div>
                );
              })
          )}
        </section>
      )}

      {tab === "teams" && (
        <div className="team-grid">
          {teams.map((tm) => (
            <button key={tm.id} className="team-tile" onClick={() => router.push(`/app?a=${tm.id}`)}>
              <Crest team={tm} size={40} />{tm.name}
            </button>
          ))}
        </div>
      )}

      {tab === "analysis" && (
        !premium ? (
          <section className="card empty">
            <h3 style={{ marginBottom: 6 }}>🔒 {t("premiumTitle")}</h3>
            <p className="muted">{t("premiumText")}</p>
            <button className="btn primary" onClick={() => app.openModal({ kind: "plans" })}>{t("goPremium")}</button>
          </section>
        ) : !proj ? (
          <section className="card empty">
            <p className="muted">{t("premiumText")}</p>
            <button className="btn primary" disabled={projBusy} onClick={runSim}>{projBusy ? "…" : t("run")}</button>
          </section>
        ) : (
          <Projection comp={comp} proj={proj} byId={byId} />
        )
      )}
    </div>
  );
}

function Projection({ comp, proj, byId }: { comp: Competition; proj: Proj; byId: Record<string, Team> }) {
  const { t } = useApp();
  const isCup = comp.type === "cup";
  const n = proj.sim.length;
  const z = comp.zones ?? { ucl: 4, uel: 2, rel: 3 };
  const sum = (r: SimRow, a: number, b: number) => r.rankProb.slice(a, b).reduce((s, x) => s + x, 0);
  const fav = [...proj.sim].sort((a, b) => b.title - a.title)[0];
  const cols: [string, (r: SimRow) => number][] = isCup
    ? [[t("top8"), (r) => sum(r, 0, 8)], [t("playoffs"), (r) => sum(r, 8, 24)], [t("elim"), (r) => sum(r, 24, n)]]
    : [[t("title"), (r) => r.title], [t("top4"), (r) => sum(r, 0, z.ucl)], [t("europe"), (r) => sum(r, 0, z.ucl + z.uel)], [t("releg"), (r) => sum(r, n - z.rel, n)]];
  const p = (x: number) => (x < 0.005 ? "–" : x > 0.995 ? ">99%" : `${pct(x)}%`);
  return (
    <>
      {!isCup && fav && (
        <section className="card row" style={{ gap: 14 }}>
          <Crest team={byId[fav.teamId]} size={40} />
          <div><div className="label">{t("favorite")}</div><b style={{ fontSize: 18 }}>{byId[fav.teamId]?.name}</b> <span className="muted">· {pct(fav.title)}% {t("chanceWin")}</span></div>
        </section>
      )}
      <section className="card">
        <h2 className="sec-title">📊 {t("t_analysis")}<small>{proj.runs.toLocaleString()} {t("sims")}</small></h2>
        <div className="tbl-wrap">
          <table>
            <thead><tr><th>#</th><th className="team">{t("t_teams")}</th><th>{t("curPts")}</th><th>{t("projPts")}</th>{cols.map(([l]) => <th key={l}>{l}</th>)}</tr></thead>
            <tbody>
              {proj.sim.map((r, i) => (
                <tr key={r.teamId}>
                  <td>{i + 1}</td>
                  <td className="team"><div><Crest team={byId[r.teamId]} size={20} />{byId[r.teamId]?.name}</div></td>
                  <td>{r.pts}</td>
                  <td className="pts">{r.projPts.toFixed(1)}</td>
                  {cols.map(([l, fn]) => <td key={l}>{p(fn(r))}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
