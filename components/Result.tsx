"use client";
import { CountUp } from "./CountUp";
import { useEffect, useState } from "react";
import { MatchValue } from "./ValueBets";
import { MatchReliability, useRelData } from "./Reliability";
import type { Reliability } from "@/lib/reliability";
import { useApp } from "./App";
import { CompBadge, Crest } from "./Crest";
import { Icon } from "./icons";
import { ModalFrame } from "./Modals";
import { ChatSheet } from "./ChatSheet";
import { MoreMarkets } from "./Markets";
import { Combos } from "./Combos";
import { PlayerMarkets } from "./PlayerMarkets";
import { compLabel, fmtDate, fmtTime } from "./format";
import { factorsOf, strengthsOf } from "@/lib/insights";
import { pct } from "@/lib/locale";
import type { Form, Prediction } from "@/lib/engine";
import { decoyAnalysis, decoyOf } from "@/lib/decoy";
import type { Analysis } from "@/lib/narrative";
import type { Competition } from "@/lib/types";
import { phaseOf } from "@/lib/phase";

const LAB = { W: { fr: "V", en: "W", es: "G" }, D: { fr: "N", en: "D", es: "E" }, L: { fr: "D", en: "L", es: "P" }, N: { fr: "–", en: "–", es: "–" } } as const;

export function FormDots({ rs }: { rs: Form["rs"] }) {
  const { locale } = useApp();
  const pad: (keyof typeof LAB)[] = [...rs];
  while (pad.length < 5) pad.unshift("N");
  return (
    <div className="form-dots">
      {pad.map((x, i) => (
        <span key={i} className={`fd ${x}`} title={x}>{LAB[x][locale]}</span>
      ))}
    </div>
  );
}

export interface ResultProps {
  P: Prediction;
  analysis: Analysis;
  aiPending: boolean;
  comp: Competition | null;
  full: boolean;
  /** Reliability index of an upcoming match (subscribers only). */
  rel?: Reliability | null;
  archived?: boolean;
  onRerun?(): void;
}

export function Result({ P, analysis: N, aiPending, comp, full, rel, archived, onRerun }: ResultProps) {
  // Free accounts: the analysis of the day's free safe pick shows its reliability block in full.
  const relDay = useRelData();
  const freeRel = !full && P.fixture && relDay?.free?.fixture.id === P.fixture.id ? relDay.free.rel : null;
  const app = useApp();
  const { t, locale } = app;
  const [global, setGlobal] = useState(true);
  const [fomo, setFomo] = useState(false);
  const [hits, setHits] = useState<{ period: "yesterday" | "week"; hits: number; total: number } | null>(null);
  useEffect(() => {
    if (fomo && !hits) fetch("/api/track").then((r) => (r.ok ? r.json() : null)).then((j) => j && setHits(j), () => {});
  }, [fomo, hits]);
  const [chat, setChat] = useState(false);
  const H = P.home;
  const A = P.away;
  const fh = global ? P.form.h : P.form.hL;
  const fa = global ? P.form.a : P.form.aL;
  const fw = (f: Form) => (f.pts >= 11 ? "🔥 " + t("greatForm") : f.pts >= 7 ? "👍 " + t("decentForm") : "⚠️ " + t("poorForm"));
  const confW = { veryHigh: 92, high: 76, moderate: 56, low: 34 }[P.conf];
  const top = Math.max(P.pH, P.pD, P.pA);
  const dec = (n: number) => (locale === "en" ? String(n) : String(n).replace(".", ","));
  const d = P.fixture ? new Date(P.fixture.date) : null;
  const cmpRow = (k: string, v: number) => (
    <div className="cmp-row" key={k}>
      <span className="num" style={{ textAlign: "right" }}>{pct(v)}%</span>
      <div className="cmp-bar left"><i style={{ width: `${pct(v)}%` }} /></div>
      <span className="l">{t(k)}</span>
      <div className="cmp-bar right"><i style={{ width: `${100 - pct(v)}%` }} /></div>
      <span className="num">{100 - pct(v)}%</span>
    </div>
  );
  const f2 = (x: number) => x.toFixed(2);
  const whyRow = (k: string, x: string, y: string) => (
    <div className="kv" key={k}><b className="num">{x}</b><span className="muted">{t(k)}</span><b className="num">{y}</b></div>
  );
  const aiBadge = aiPending ? (
    <small>✍️ {t("ai_pending")}</small>
  ) : N.source === "claude" ? (
    <small>✨ {t("ai_done")}</small>
  ) : null;

  const share = () => {
    const dd = P.fixture ? ` (${fmtDate(locale, P.fixture.date, { day: "numeric", month: "long" })})` : "";
    let s = `⚽ ${H.name} vs ${A.name}${dd}\n${N.summary}`;
    if (full) s += `\n1 ${pct(P.pH)}% · N ${pct(P.pD)}% · 2 ${pct(P.pA)}% · ${t("topScores")}: ${P.scores.slice(0, 2).map((x) => x.s).join(` ${t("or")} `)}`;
    s += "\n— PredictFoot";
    const done = () => app.toast(t("shared"));
    try {
      navigator.clipboard.writeText(s).then(done, done);
    } catch {
      done();
    }
  };

  // Rendered twice: with the real numbers for subscribers, with a decoy behind the blur.
  const renderPremium = (P: Prediction, N: Analysis) => {
    const top = Math.max(P.pH, P.pD, P.pA);
    return (
    <>
      <section className="card">
        <h2 className="sec-title">📈 {t("exact")}</h2>
        <div className="probs">
          {([["homeWin", P.pH, H.name], ["draw", P.pD, ""], ["homeWin", P.pA, A.name]] as const).map(([k, v, name], i) => (
            <div key={i} className={`prob ${v === top ? "top" : ""}`}>
              <span className="gauge" style={{ ["--p" as string]: pct(v) }}>
                <svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="27" className="g-bg" /><circle cx="32" cy="32" r="27" className="g-fg" pathLength={100} /></svg>
                <b className="num"><CountUp to={pct(v)} />%</b>
              </span>
              <small>{t(k, { team: name })}</small>
            </div>
          ))}
        </div>
      </section>
      {N.alternatives.map((s, i) => (
        <section className="card" key={i}>
          <h2 className="sec-title">📌 {t("scenarioN", { n: i + 2 })}{aiBadge}</h2>
          <div className="subcard"><b>{s.title}</b><p className="prose" style={{ margin: "6px 0 0" }}>{s.detail}</p></div>
        </section>
      ))}
      <section className="card">
        <h2 className="sec-title">🎯 {t("ourPicks")}</h2>
        <div className="grid2">
          <div className="subcard">
            <div className="kv"><span>{t("xg")}</span><b className="num">{f2(P.lh)} – {f2(P.la)}</b></div>
            <div className="kv"><span>{t("btts")}</span><b className="num">{pct(P.btts)}%</b></div>
            {[1.5, 2.5, 3.5].map((n) => (
              <div className="kv" key={n}><span>{t("over", { n: dec(n) })}</span><b className="num">{pct(P.over[String(n)])}%</b></div>
            ))}
            <div className="kv"><span>{t("under", { n: dec(2.5) })}</span><b className="num">{pct(1 - P.over["2.5"])}%</b></div>
          </div>
          <div className="subcard">
            <div className="label" style={{ marginBottom: 8 }}>{t("topScores")}</div>
            <p className="two-scores">{t("twoScores")} <b className="num">{P.scores.slice(0, 2).map((x) => x.s.replace("-", " - ")).join(` ${t("or")} `)}</b></p>
            <div className="score-grid">
              {P.scores.map((s, i) => (
                <div key={s.s} className="score" style={i < 2 ? { borderColor: "var(--accent-2)" } : undefined}>
                  <b className="num">{s.s.replace("-", " - ")}</b>
                  <small className="muted num">{(s.p * 100).toFixed(1)}%</small>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
      <MoreMarkets P={P} />
      <Combos P={P} notes={aiPending ? undefined : N.combos} />
      <section className="card">
        <h2 className="sec-title">⚖️ {t("compare")}</h2>
        <div className="row" style={{ justifyContent: "space-between", fontSize: 12, fontWeight: 600 }}>
          <span style={{ color: "var(--accent-2)" }}>{H.name}</span>
          <span style={{ color: "#c4b5fd" }}>{A.name}</span>
        </div>
        {cmpRow("attack", P.cmp.att)}
        {cmpRow("defense", P.cmp.def)}
        {cmpRow("form", P.cmp.form)}
        {cmpRow("h2h", P.cmp.h2h)}
        {cmpRow("overall", P.cmp.overall)}
        <div className="label" style={{ margin: "14px 0 6px" }}>{t("h2h")}</div>
        {P.h2h.length ? (
          P.h2h.map((g) => (
            <div className="kv" key={g.id}>
              <span className="faint num" style={{ fontSize: 12 }}>{fmtDate(locale, g.date, { month: "short", year: "numeric" })}</span>
              <span>
                {g.homeId === H.id ? H.name : A.name} <b className="num">{g.hs} - {g.as}</b> {g.homeId === H.id ? A.name : H.name}
              </span>
            </div>
          ))
        ) : (
          <p className="faint" style={{ fontSize: 12, margin: 0 }}>—</p>
        )}
      </section>
      <PlayerMarkets P={P} active={full} />
      <section className="card">
        <h2 className="sec-title">🧩 {t("strengths")}</h2>
        <div className="grid2">
          {(["h", "a"] as const).map((sd) => {
            const tm = sd === "h" ? H : A;
            return (
              <div className="subcard" key={sd}>
                <div className="row" style={{ marginBottom: 6 }}><Crest team={tm} size={20} /><b>{tm.name}</b></div>
                {strengthsOf(P, sd, locale).map(([s, x], i) => (
                  <p key={i} style={{ margin: "4px 0", fontSize: 13 }}>
                    <span style={{ color: s === "+" ? "var(--win)" : s === "-" ? "var(--loss)" : "var(--muted)", fontWeight: 700 }}>{s === "+" ? "▲" : s === "-" ? "▼" : "•"}</span> {x}
                  </p>
                ))}
              </div>
            );
          })}
        </div>
      </section>
      <section className="card">
        <h2 className="sec-title">🧱 {t("factors")}</h2>
        {factorsOf(P, locale).map(([tm, x], i) => (
          <div className="factor" key={i}>
            <span className="tag" style={{ background: tm.id === H.id ? "var(--accent)" : "#a78bfa", color: "#fff" }}>{tm.name[0]}</span>
            <span>{x}</span>
            <span className="faint" style={{ marginLeft: "auto", fontSize: 12 }}>{tm.name}</span>
          </div>
        ))}
      </section>
        <section className="card">
        <details>
          <summary style={{ cursor: "pointer" }}>
            <b style={{ fontFamily: "var(--font-display)", fontSize: 15 }}>🧮 {t("why")}</b> <span className="faint" style={{ fontSize: 12 }}>{t("whyNote")}</span>
          </summary>
          <div style={{ marginTop: 12 }}>
            <div className="row" style={{ justifyContent: "space-between", fontSize: 12, fontWeight: 600 }}>
              <span style={{ color: "var(--accent-2)" }}>{H.name}</span>
              <span style={{ color: "#c4b5fd" }}>{A.name}</span>
            </div>
            {whyRow("w_att", f2(P.why.h.att), f2(P.why.a.att))}
            {whyRow("w_def", f2(P.why.h.def), f2(P.why.a.def))}
            {whyRow("w_home", `×${f2(P.why.homeAdv)}`, "×1.00")}
            {whyRow("w_form", `×${f2(P.why.h.form)}`, `×${f2(P.why.a.form)}`)}
            {whyRow("w_lambda", f2(P.lh), f2(P.la))}
            <p className="faint" style={{ fontSize: 12, margin: "10px 0 0" }}>
              {t("w_formula")} {t("w_base", { h: f2(P.why.base.mh), a: f2(P.why.base.ma), n: P.why.base.n })}
            </p>
          </div>
        </details>
      </section>
    </>
    );
  };

  return (
    <>
      <div id="result" style={{ marginTop: 14 }} className="stack">
        {archived && (
          <div className="archived">
            <span>🗂️ {t("archived")}</span>
            {onRerun && <button className="btn sm" onClick={onRerun}>{t("rerun")}</button>}
          </div>
        )}
        <div className={`vs-hero fav-${full ? (P.pH >= P.pA ? "h" : "a") : null}`} key={H.id + A.id} aria-hidden="true">
          <span className="spot" />
          <span className="vs-side h"><Crest team={H} size={72} /><b>{H.name}</b></span>
          <span className="vs"><i>VS</i></span>
          <span className="vs-side a"><Crest team={A} size={72} /><b>{A.name}</b></span>
        </div>
        <section className="card">
          <div className="match-head">
            <Crest team={H} size={40} />
            <div className="ttl"><small>{t("analyzed")}</small><b>{H.name} vs {A.name}</b></div>
            <Crest team={A} size={40} />
            <div style={{ textAlign: "right" }}>
              <span className="ready">{t("ready")}</span>
              <div className="faint" style={{ fontSize: 11, marginTop: 4 }}>{t("basedOn")}</div>
            </div>
          </div>
          <div className="row" style={{ gap: 8, marginTop: 12, flexWrap: "wrap" }}>
            {[H, A].map((tm) => (
              <button key={tm.id} className={`btn sm fav-btn ${app.isFav(tm.id) ? "on" : ""}`} aria-pressed={app.isFav(tm.id)} onClick={() => app.toggleFav(tm)}>
                {Icon.star()}<span>{tm.name}</span>
              </button>
            ))}
            <button className="btn sm" style={{ marginLeft: "auto" }} onClick={share}>{Icon.copy()}{t("share")}</button>
          </div>
          <div className="chips">
            {comp && <span className="row" style={{ gap: 6 }}><CompBadge comp={comp} size={18} />{compLabel(locale, comp)}</span>}
            {d && <span>📅 {fmtDate(locale, d, { day: "numeric", month: "long", year: "numeric" })} · {fmtTime(locale, d)}</span>}
            <span>📍 {P.neutral ? t("neutral") : H.name}</span>
            {app.status?.provider === "demo" && <span className="demo-badge">{t("demo")}</span>}
          </div>
        </section>
        {!P.finished && P.fixture && phaseOf(P.fixture) === "live" && (
          <section className="card rlive" style={{ marginTop: 0 }}>
            <h3><span className="live-dot" aria-hidden="true" /> {t("live_match_title")}</h3>
            <p className="faint" style={{ margin: "4px 0 0" }}>{t("live_match_sub")}</p>
          </section>
        )}
        {!P.finished && P.fixture && phaseOf(P.fixture) === "upcoming" && <MatchReliability rel={full ? rel ?? null : freeRel} locked={!full && !freeRel} P={P} />}
        {!P.finished && <MatchValue fixtureId={P.fixture?.id ?? null} kickoff={P.fixture?.date ?? null} />}
        {P.finished && (
          <section className="card">
            <h2 className="sec-title">🏁 {t("finished")}</h2>
            <div className="row" style={{ justifyContent: "center", gap: 18, margin: "6px 0 4px" }}>
              <Crest team={H} size={34} />
              <b className="num" style={{ fontFamily: "var(--font-display)", fontSize: 30 }}>{P.finished.hs} - {P.finished.as}</b>
              <Crest team={A} size={34} />
            </div>
            <PostMatch P={P} />
          </section>
        )}
        <section className="card">
          <h2 className="sec-title">📊 {t("recentForm")}<small>{global ? t("globalForm") : t("leagueForm")}</small></h2>
          <div className="grid2">
            {([[H, fh], [A, fa]] as const).map(([tm, f]) => (
              <div className="subcard" key={tm.id}>
                <div className="row"><Crest team={tm} size={26} /><div><b>{tm.name}</b><div className="muted" style={{ fontSize: 12 }}>{fw(f)}</div></div></div>
                <div className="row" style={{ justifyContent: "space-between", marginTop: 10 }}>
                  <FormDots rs={f.rs} />
                  <span className="muted num" style={{ fontSize: 12 }}>{t("wdl")} {f.w}-{f.d}-{f.l}</span>
                </div>
              </div>
            ))}
          </div>
          {P.fixture && <button className="btn sm block" style={{ marginTop: 10 }} onClick={() => setGlobal(!global)}>{global ? t("showLeague") : t("showGlobal")}</button>}
        </section>
        <section className="card">
          <h2 className="sec-title">🔍 {t("summary")}{aiBadge}</h2>
          <div className="prose"><p>{N.summary}</p></div>
          <p className="faint" style={{ fontSize: 11.5, margin: 0 }}>{N.news ? t("sumNews") : t("sumStats")}</p>
        </section>
        <section className="card">
          <h2 className="sec-title">📌 {t("scenario1")}{aiBadge}</h2>
          <div className="subcard prose">{N.scenario.map((p, i) => <p key={i} style={{ margin: 0 }}>{p}</p>)}</div>
        </section>
        <section className="card">
          <h2 className="sec-title">🎯 {t("confidence")}</h2>
          <div className="conf"><div className="bar"><i style={{ width: `${confW}%` }} /></div><b>{t(P.conf)}</b></div>
          <p className="faint" style={{ fontSize: 12, margin: "8px 0 0" }}>{t("confNote")}</p>
        </section>
        {full ? (
          renderPremium(P, N)
        ) : (
          <div className="lock-wrap">
            {/* Like Visifoot: the blur hides placeholder content, never the real analysis. */}
            <div className="blurred" aria-hidden="true" inert>{renderPremium(decoyOf(P), decoyAnalysis(N, t("fakeScen"), t("fakeScenD")))}</div>
            <div className="lock-over">
              <div className="lock-box">
                <div style={{ color: "var(--accent-2)" }}>{Icon.lock()}</div>
                <h3>{t("lockTitle", { p: 15 })}</h3>
                <div className="bar" style={{ margin: "10px 0" }}><i style={{ width: "15%" }} /></div>
                <p className="muted" style={{ fontSize: 13 }}>{t("lockText")}</p>
                <button className="btn primary" onClick={() => setFomo(true)}>🔓 {t("lockBtn")}</button>
              </div>
            </div>
          </div>
        )}
        <p className="faint" style={{ textAlign: "center", fontSize: 12 }}>{t("disclaimer")}</p>
      </div>
      <button className="btn primary chat-fab" onClick={() => setChat(true)}>{Icon.chat()}<span>{t("askAI")}</span></button>
      {chat && <ChatSheet P={P} onClose={() => setChat(false)} />}
      {fomo && (
        <ModalFrame onClose={() => setFomo(false)}>
          {hits && hits.hits > 0 && (
            <p style={{ textAlign: "center", margin: "0 0 8px" }}>
              <span className="demo-badge">{t(hits.period === "yesterday" ? "u_hitsY" : "u_hitsW", { n: hits.hits, total: hits.total })}</span>
            </p>
          )}
          <h2>{t("u_see")}</h2>
          <ul className="unlock-list">
            <li className="label">{t("u_whatUnlock")}</li>
            {[["🎯", "u_score"], ["📊", "u_probs"], ["🔮", "u_scen"], ["⚽", "u_goals"], ["📝", "u_full"]].map(([i, k]) => <li key={k}>🔒 {i} {t(k)}</li>)}
          </ul>
          {P.fixture && Date.parse(P.fixture.date) > Date.now() && (() => {
            const ms = Date.parse(P.fixture.date) - Date.now();
            return (
              <div className="countdown"><span style={{ fontSize: 22 }}>⏱️</span><div>{H.name} vs {A.name} — {t("u_starts")}<b className="num">{Math.floor(ms / 864e5)}{locale === "fr" ? "j" : "d"} {Math.floor((ms % 864e5) / 36e5)}h</b></div></div>
            );
          })()}
          <button className="btn primary block" onClick={() => { setFomo(false); app.openModal({ kind: "plans" }); }}>{t("lockBtn")}</button>
        </ModalFrame>
      )}
    </>
  );
}


/** A finished match: our pre-match call (built only from earlier games) set against the result. */
function PostMatch({ P }: { P: Prediction }) {
  const { t } = useApp();
  const F = P.finished!;
  const side = (h: number, a: number) => (h > a ? "1" : h < a ? "2" : "N");
  const real = side(F.hs, F.as);
  const pick = P.pH >= P.pD && P.pH >= P.pA ? "1" : P.pA >= P.pD ? "2" : "N";
  const label = (k: string) => (k === "1" ? `${t("ft_win")} ${P.home.name}` : k === "2" ? `${t("ft_win")} ${P.away.name}` : t("ft_draw"));
  const goals = F.hs + F.as;
  const rows: [string, string, boolean][] = [
    [t("ft_result"), `${label(pick)} (${Math.round(Math.max(P.pH, P.pD, P.pA) * 100)}%)`, pick === real],
    [t("ft_score"), P.scores.slice(0, 2).map((x) => x.s.replace("-", " - ")).join(` ${t("or")} `), P.scores.slice(0, 2).some((x) => x.s === `${F.hs}-${F.as}`)],
    [t("ft_btts"), P.btts >= 0.5 ? t("ft_yes") : t("ft_no"), (P.btts >= 0.5) === (F.hs > 0 && F.as > 0)],
    [t("ft_over"), P.over["2.5"] >= 0.5 ? "+2.5" : "-2.5", (P.over["2.5"] >= 0.5) === goals > 2.5],
  ];
  const hits = rows.filter((r) => r[2]).length;
  return (
    <div style={{ marginTop: 12 }}>
      <p className="muted" style={{ fontSize: 13, textAlign: "center", margin: "0 0 10px" }}>{t("ft_intro")}</p>
      {rows.map(([k, v, ok]) => (
        <div key={k} className="row" style={{ justifyContent: "space-between", padding: "7px 0", borderTop: "1px solid var(--line)" }}>
          <span className="muted" style={{ fontSize: 13 }}>{k}</span>
          <span><b>{v}</b> {ok ? "✅" : "❌"}</span>
        </div>
      ))}
      <p style={{ textAlign: "center", margin: "10px 0 0", fontWeight: 700 }}>{t("ft_total").replace("{n}", String(hits)).replace("{m}", String(rows.length))}</p>
    </div>
  );
}
