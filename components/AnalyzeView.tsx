"use client";
import { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { useApp, type HistoryItem } from "./App";
import { CompBadge, Crest } from "./Crest";
import { TeamField } from "./TeamField";
import { MATCH_VIEW } from "./BackNav";
import { Result } from "./Result";
import { DayCombos } from "./DayCombos";
import { WatchList } from "./WatchList";
import { PopularList } from "./PopularList";
import { ResultsTicker } from "./ResultsTicker";
import { ValueBadge, ValueTeaser, useValueBadges } from "./ValueBets";
import { RelBadge, RelTeaserCard, useRelScores } from "./Reliability";
import { compLabel, fmtDate, fmtTime } from "./format";
import { keepFresh, notStarted } from "./fresh";
import { LOCALE_TAG, pct } from "@/lib/locale";
import type { Competition, Fixture, Team } from "@/lib/types";

type Pick = { fixture: Fixture; home: Team; away: Team; comp: Competition; pr: [number, number, number] };
type Current = HistoryItem & { aiPending: boolean; archived: boolean };

/** Passes the address's query (?a=…&b=…, ?h=…) up; only this empty piece waits for it. */
function QueryParams({ onChange }: { onChange: (p: URLSearchParams) => void }) {
  const params = useSearchParams();
  useEffect(() => onChange(new URLSearchParams(params.toString())), [params, onChange]);
  return null;
}

export function AnalyzeView() {
  const app = useApp();
  const { t, locale, user } = app;
  const badges = useValueBadges();
  const rel = useRelScores();
  // Read through <QueryParams> so the page itself is built ahead of time and shows at once.
  const [params, setParams] = useState<URLSearchParams>(() => new URLSearchParams());
  const router = useRouter();
  const [A, setA] = useState<Team | null>(null);
  const [B, setB] = useState<Team | null>(null);
  const [err, setErr] = useState("");
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [cur, setCur] = useState<Current | null>(null);
  const [week, setWeek] = useState<Pick[] | null>(null);
  const [weekComp, setWeekComp] = useState<string | null>(null);
  const [upcoming, setUpcoming] = useState<{ fixtures: Fixture[]; teams: Team[] } | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);

  // Reopen an analysis from the history page.
  useEffect(() => {
    const h = params.get("h");
    if (!h || !app.ready) return;
    const item = app.history.find((x) => x.prediction.id === h);
    if (item) {
      setA(item.prediction.home);
      setB(item.prediction.away);
      setCur({ ...item, aiPending: false, archived: true });
    }
    router.replace(item ? MATCH_VIEW : "/app");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params, app.ready]);

  // Prefill from links such as /?a=<teamId>&b=<teamId> (competition pages).
  useEffect(() => {
    const a = params.get("a");
    const b = params.get("b");
    if (!a && !b) return;
    const load = (id: string | null) => (id ? fetch(`/api/teams/${encodeURIComponent(id)}`).then((r) => (r.ok ? r.json() : null)).then((j) => j?.team ?? null) : Promise.resolve(null));
    Promise.all([load(a), load(b)]).then(([ta, tb]) => {
      if (ta) setA(ta);
      if (tb) setB(tb);
      setCur(null);
    });
    router.replace(MATCH_VIEW);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  // An open match (teams picked, analysis shown) has its own address, so the back arrow and the
  // phone's back button return to the list instead of leaving the page.
  const open = Boolean(A || B || cur || running);
  useEffect(() => {
    if (open && !["vue", "a", "b", "h"].some((k) => params.has(k))) window.history.pushState(null, "", MATCH_VIEW);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const hadView = useRef(false);
  useEffect(() => {
    const v = params.has("vue");
    if (hadView.current && !v && !["a", "b", "h"].some((k) => params.has(k))) {
      setA(null);
      setB(null);
      setCur(null);
      setErr("");
      window.scrollTo(0, 0);
    }
    hadView.current = v;
  }, [params]);

  useEffect(() => {
    let alive = true;
    const stop = keepFresh(() =>
      fetch("/api/fixtures/week", { cache: "no-store" }).then((r) => r.json()).then((j) => alive && setWeek(j.picks ?? []), () => alive && setWeek((w) => w ?? [])),
    );
    return () => { alive = false; stop(); };
  }, []);
  useEffect(() => {
    setUpcoming(null);
    if (!A) return;
    fetch(`/api/fixtures/search?teamId=${encodeURIComponent(A.id)}`).then((r) => r.json()).then(setUpcoming, () => setUpcoming({ fixtures: [], teams: [] }));
  }, [A]);

  const run = async (h = A, a = B) => {
    setErr("");
    if (!h || !a) return setErr(t("pickBoth"));
    if (h.id === a.id) return setErr(t("sameTeam"));
    if (!user) return app.openModal({ kind: "auth", mode: "signup" });
    setRunning(true);
    setCur(null);
    setProgress(4);
    const iv = setInterval(() => setProgress((p) => Math.min(92, p + 6 + Math.floor(Math.random() * 6))), 300);
    const minWait = new Promise((r) => setTimeout(r, 1600));
    try {
      const res = await fetch("/api/predict", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ team1Id: h.id, team2Id: a.id, locale }),
      });
      const j = await res.json();
      await minWait;
      if (res.status === 401) {
        app.openModal({ kind: "auth", mode: "login" });
        return;
      }
      if (!res.ok) throw new Error(j.error ?? "Erreur");
      // Real accounts: the server says whether this analysis is unlocked and counts it.
      const done = Boolean(j.prediction?.finished); // finished match: never counted
      const full = typeof j.full === "boolean" ? j.full : done ? app.canFull(true) : app.canFull();
      if (j.usage) app.syncUsage(j.usage);
      else if (full && !done) app.bump("used");
      const item: HistoryItem = { prediction: j.prediction, analysis: j.analysis, comp: j.comp, full, rel: full ? j.rel ?? null : null };
      const aiPending = Boolean(j.ai); // like Visifoot: free users also get the AI summary and scenario #1
      setCur({ ...item, aiPending, archived: false });
      app.pushHistory(item);
      setTimeout(() => resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
      if (aiPending) {
        fetch("/api/analysis", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ team1Id: h.id, team2Id: a.id, locale }),
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((x) => {
            setCur((c) => (c && c.prediction.id === item.prediction.id ? { ...c, analysis: x?.analysis ?? c.analysis, aiPending: false } : c));
            if (x?.analysis) app.pushHistory({ ...item, analysis: x.analysis });
          })
          .catch(() => setCur((c) => (c ? { ...c, aiPending: false } : c)));
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Erreur");
    } finally {
      clearInterval(iv);
      setRunning(false);
      setProgress(100);
    }
  };

  const steps = ["st1", "st2", "st3", "st4", "st5"];
  const C = 2 * Math.PI * 42;
  const byId = Object.fromEntries((upcoming?.teams ?? []).map((x) => [x.id, x]));
  // Matches of the week still to come (one may have kicked off since the download).
  const comingWeek = week?.filter((w) => notStarted(w.fixture)) ?? null;
  const weekComps = comingWeek ? [...new Map(comingWeek.map((w) => [w.comp.id, w.comp])).values()] : [];
  const shownWeek = (comingWeek ?? []).filter((w) => !weekComp || w.comp.id === weekComp);
  // Group by Paris calendar day, in date order.
  const weekDays = Object.entries(
    shownWeek.reduce<Record<string, Pick[]>>((g, w) => {
      const k = new Date(w.fixture.date).toLocaleDateString("en-CA", { timeZone: "Europe/Paris" });
      (g[k] ??= []).push(w);
      return g;
    }, {}),
  );

  return (
    <div className="col">
      <Suspense fallback={null}>
        <QueryParams onChange={setParams} />
      </Suspense>
      <header className="page-head">
        <h1>{t("an_title")}</h1>
        <p>{t("an_sub")}</p>
        <div className="sub">{t("an_ai")}</div>
      </header>
      {/* While the week loads, an empty strip holds the ticker's place so the page below doesn't jump down. */}
      {week === null && <div className="ticker ticker-wait" aria-hidden="true" />}
      {comingWeek && comingWeek.length > 0 && (
        <div className="ticker" aria-hidden="true">
          <div className="ticker-track">
            {[...comingWeek.slice(0, 12), ...comingWeek.slice(0, 12)].map(({ fixture: f, home: H, away: W, pr: [h, d, a] }, i) => (
              <button key={f.id + "-" + i} tabIndex={-1} className="tick" onClick={() => { setA(H); setB(W); }}>
                <span className="live-dot" />
                <Crest team={H} size={16} />{H.name}<span className="vsx">vs</span>{W.name}<Crest team={W} size={16} />
                <b className="num">1 {pct(h)}% · N {pct(d)}% · 2 {pct(a)}%</b>
              </button>
            ))}
          </div>
        </div>
      )}
      <section className="card picker">
        <div className="label" style={{ marginBottom: 10 }}>{t("toAnalyze")}</div>
        <div className="crest-big">{A && <Crest team={A} size={44} />}</div>
        <TeamField id="teamA" placeholder={t("searchA")} value={A} onPick={(x) => { setA(x); setCur(null); }} />
        <div className="vs">VS</div>
        <div className="crest-big">{B && <Crest team={B} size={44} />}</div>
        <TeamField id="teamB" placeholder={t("searchB")} value={B} onPick={(x) => { setB(x); setCur(null); }} />
        {app.favs.length > 0 && (
          <div className="chipsel" aria-label={t("favs")}>
            <span className="label" style={{ alignSelf: "center" }}>⭐ {t("favs")}</span>
            {app.favs.map((f) => (
              <button key={f.id} onClick={() => (!A ? setA(f) : setB(f))}>
                <Crest team={f} size={18} />
                {f.name}
              </button>
            ))}
          </div>
        )}
        {err && <div className="err">{err}</div>}
        <button className="btn primary block" style={{ marginTop: 14 }} disabled={running} onClick={() => run()}>
          {running ? `${t("inProgress")}… ${progress}%` : t("analyze")}
        </button>
        {!user && app.ready && (
          <div className="auth-cta">
            <p>{t("unlockCta")}</p>
            <div className="grid2">
              <button className="btn" onClick={() => app.openModal({ kind: "auth", mode: "login" })}>{t("login")}</button>
              <button className="btn primary" onClick={() => app.openModal({ kind: "auth", mode: "signup" })}>{t("signup")}</button>
            </div>
          </div>
        )}
      </section>

      <div ref={resultRef}>
        {running ? (
          <section className="card progress-card" style={{ marginTop: 14 }}>
            <div className="ring">
              <svg width="96" height="96">
                <circle cx="48" cy="48" r="42" stroke="rgba(148,178,255,.15)" strokeWidth="7" fill="none" />
                <circle cx="48" cy="48" r="42" stroke="url(#gr)" strokeWidth="7" fill="none" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - progress / 100)} />
                <defs>
                  <linearGradient id="gr"><stop offset="0" stopColor="#3b82f6" /><stop offset="1" stopColor="#38bdf8" /></linearGradient>
                </defs>
              </svg>
              <span className="ball" aria-hidden="true">⚽</span>
              <b className="num">{progress}%</b>
            </div>
            <b>{t("inProgress")}…</b>
            <ul className="steps">
              {steps.map((k, i) => {
                const at = Math.min(4, Math.floor(progress / 20));
                return (
                  <li key={k} className={i < at ? "done" : i === at ? "now" : ""}>
                    <span className="dot" aria-hidden="true">{i < at ? "✓" : ""}</span>
                    {t(k)}
                  </li>
                );
              })}
            </ul>
            <div className="bar live"><i style={{ width: `${progress}%` }} /></div>
          </section>
        ) : cur ? (
          <Result
            P={cur.prediction}
            analysis={cur.analysis}
            aiPending={cur.aiPending}
            comp={cur.comp}
            full={cur.full}
            rel={cur.rel ?? null}
            archived={cur.archived}
            onRerun={() => run(cur.prediction.home, cur.prediction.away)}
          />
        ) : A ? (
          <section className="card" style={{ marginTop: 14 }}>
            <h2 className="sec-title">{t("upcoming")}</h2>
            {!upcoming ? (
              <p className="muted">…</p>
            ) : upcoming.fixtures.length ? (
              <div className="fx-list">
                {upcoming.fixtures.map((f) => {
                  const H = byId[f.homeId];
                  const W = byId[f.awayId];
                  if (!H || !W) return null;
                  const live = !notStarted(f);
                  return (
                    <button key={f.id} className={`fx${live ? " is-live" : ""}`} onClick={() => { setA(H); setB(W); }}>
                      <span className="d num">{fmtDate(locale, f.date)}<br />{fmtTime(locale, f.date)}</span>
                      <span className="h"><span className={H.id === A.id ? "me" : ""}>{H.name}</span><Crest team={H} size={22} /></span>
                      <span className="x num">{live ? <span className="live-tag"><span className="live-dot" aria-hidden="true" />{t("wl_live")}</span> : "VS"}</span>
                      <span className="a"><Crest team={W} size={22} /><span className={W.id === A.id ? "me" : ""}>{W.name}</span></span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="muted">{t("noUpcoming")}</p>
            )}
          </section>
        ) : (
          <>
          <RelTeaserCard />
          <ValueTeaser />
          <ResultsTicker compact />
          <PopularList onPick={(h, a) => router.push(`/app?a=${encodeURIComponent(h)}&b=${encodeURIComponent(a)}`)} />
          <WatchList onPick={(h, a) => router.push(`/app?a=${encodeURIComponent(h)}&b=${encodeURIComponent(a)}`)} />
          <DayCombos onPick={(h, a) => router.push(`/app?a=${encodeURIComponent(h)}&b=${encodeURIComponent(a)}`)} />
          {comingWeek && comingWeek.length ? (
          <section className="card" style={{ marginTop: 14 }}>
            <h2 className="sec-title">🗓️ {t("weekPicks")}<small>{t("weekCount", { n: shownWeek.length })}</small></h2>
            <div className="chipsel week-filter">
              <button className={!weekComp ? "on" : ""} onClick={() => setWeekComp(null)}>{t("allComps")}</button>
              {weekComps.map((c) => (
                <button key={c.id} className={weekComp === c.id ? "on" : ""} onClick={() => setWeekComp(c.id)}>
                  <CompBadge comp={c} size={16} />{compLabel(locale, c)}
                </button>
              ))}
            </div>
            <div className="week-scroll">
              {weekDays.map(([day, list]) => (
                <div key={day}>
                  <div className="day-head">{new Date(`${day}T12:00:00Z`).toLocaleDateString(LOCALE_TAG[locale], { weekday: "long", day: "numeric", month: "long" })}<span>{list.length}</span></div>
                  {list.map(({ fixture: f, home: H, away: W, comp, pr: [h, d, a] }) => (
                    <button key={f.id} className="wk" onClick={() => { setA(H); setB(W); }}>
                      <div className="top"><Crest team={H} size={18} /><span>{H.name}</span><span className="vsx">vs</span><span>{W.name}</span><Crest team={W} size={18} /><span className="badges"><RelBadge score={rel[f.id]} /><ValueBadge bet={badges[f.id]} /></span></div>
                      <div className="mini1x2"><i style={{ width: `${h * 100}%` }} /><i style={{ width: `${d * 100}%` }} /><i style={{ width: `${a * 100}%` }} /></div>
                      <div className="meta num"><span><CompBadge comp={comp} size={14} /> {compLabel(locale, comp)} · {fmtTime(locale, f.date)}</span><span>1 {pct(h)}% · N {pct(d)}% · 2 {pct(a)}%</span></div>
                    </button>
                  ))}
                </div>
              ))}
            </div>
          </section>
          ) : null}
          </>
        )}
      </div>
    </div>
  );
}
