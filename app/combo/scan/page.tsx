"use client";
import "../../scan.css";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useApp } from "@/components/App";
import { Icon } from "@/components/icons";
import { Capture } from "@/components/scan/Capture";
import { ReportView, pcs, type Report } from "@/components/scan/Report";
import { ANALYZE_STEPS, READ_STEPS, Steps } from "@/components/scan/Steps";
import { Verify, type Meta, type Row } from "@/components/scan/Verify";
import type { Prepared } from "@/components/scan/image";
import { scanT, type ScanKey } from "@/components/scan/strings";
import { PLANS } from "@/lib/plans";
import type { LegKey } from "@/lib/combos";
import type { ScannedCoupon } from "@/lib/scan/coupon";
import type { Identified } from "@/lib/scan/identify";
import type { LegOut } from "@/lib/scan/analyze";

type Stage = "capture" | "reading" | "verify" | "analyzing" | "result";
type Saved = { id: string; at: string; report: Report; rows: Row[]; meta: Meta };

/** The same bet seen from the other team's side (our model may list the teams the other way). */
const FLIP: Partial<Record<LegKey, LegKey>> = { "1": "2", "2": "1", "1X": "X2", X2: "1X", hScores: "aScores", aScores: "hScores", hCS: "aCS", aCS: "hCS", h2plus: "a2plus", a2plus: "h2plus" };
const SAVE_KEY = "pf_scans";
const num = (s: string) => {
  const v = Number(s.replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(v) && v > 0 ? v : null;
};
const loadSaved = (): Saved[] => {
  try {
    return JSON.parse(localStorage.getItem(SAVE_KEY) ?? "[]");
  } catch {
    return [];
  }
};

const ERR: Record<string, ScanKey> = { unreadable: "err_unreadable", ai_off: "err_ai_off", rate_limited: "err_rate", limit_reached: "err_limit", bad_format: "err_format", too_big: "err_big", too_many: "err_many" };

export default function ScanPage() {
  const app = useApp();
  const { locale, user, plan } = app;
  const t = useMemo(() => scanT(locale), [locale]);
  const paid = !!user && PLANS[plan].full;
  const [stage, setStage] = useState<Stage>("capture");
  const [preview, setPreview] = useState<string | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [meta, setMeta] = useState<Meta>({ bookmaker: "", stake: "", totalOdds: "", potentialWin: "", currency: null, shownCount: null, issues: [] });
  const [report, setReport] = useState<Report | null>(null);
  const [err, setErr] = useState("");
  const [done, setDone] = useState(false);
  const [saved, setSaved] = useState<Saved[]>([]);
  const [isSaved, setIsSaved] = useState(false);

  useEffect(() => {
    setSaved(loadSaved());
  }, []);
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [stage]);

  const fail = async (r: Response) => {
    const j = await r.json().catch(() => null);
    if (r.status === 403) app.openModal({ kind: "plans" });
    if (r.status === 401) app.openModal({ kind: "auth", mode: "login" });
    return t(ERR[j?.error as string] ?? "err_generic");
  };

  const read = async (body: object, img?: Prepared) => {
    setErr("");
    setDone(false);
    setPreview(img?.preview ?? null);
    setStage("reading");
    try {
      const r = await fetch("/api/scan/read", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (!r.ok) throw new Error(await fail(r));
      const j = (await r.json()) as { coupon: ScannedCoupon; matches: Identified[] };
      const c = j.coupon;
      setRows(
        c.selections.map((s, i) => {
          const m = j.matches[i];
          return {
            id: i + 1,
            home: m?.home ?? null,
            away: m?.away ?? null,
            status: m?.status ?? "missing",
            confirmed: false,
            key: s.key ?? "",
            scorer: s.scorer ?? "",
            odds: s.odds != null ? String(s.odds) : "",
            raw: [s.home && s.away ? `${s.home} – ${s.away}` : s.home ?? s.away ?? "", [s.market, s.pick].filter(Boolean).join(" : ")].filter(Boolean).join(" · "),
            legible: s.legible,
            date: m?.date ?? null,
          };
        }),
      );
      setMeta({
        bookmaker: c.bookmaker ?? "",
        stake: c.stake != null ? String(c.stake) : "",
        totalOdds: c.totalOdds != null ? String(c.totalOdds) : "",
        potentialWin: c.potentialWin != null ? String(c.potentialWin) : "",
        currency: c.currency,
        shownCount: c.shownCount,
        issues: c.issues,
      });
      setDone(true);
      setTimeout(() => setStage("verify"), 450);
    } catch (e) {
      setErr(e instanceof Error && e.message ? e.message : t("err_generic"));
      setStage("capture");
    }
  };

  const analyze = async (list = rows) => {
    setErr("");
    setDone(false);
    setIsSaved(false);
    setStage("analyzing");
    try {
      const r = await fetch("/api/scan/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          locale,
          bookmaker: meta.bookmaker.trim() || null,
          currency: meta.currency,
          stake: num(meta.stake),
          totalOdds: num(meta.totalOdds),
          potentialWin: num(meta.potentialWin),
          legs: list.map((x) => ({ team1Id: x.home!.id, team2Id: x.away!.id, key: x.key === "scorer" ? undefined : x.key, scorer: x.key === "scorer" ? x.scorer : undefined, odds: num(x.odds), raw: x.raw })),
        }),
      });
      if (!r.ok) throw new Error(await fail(r));
      const rep = (await r.json()) as Report;
      setDone(true);
      app.refresh?.();
      setTimeout(() => {
        setReport(rep);
        setStage("result");
      }, 450);
    } catch (e) {
      setErr(e instanceof Error && e.message ? e.message : t("err_generic"));
      setStage("verify");
    }
  };

  /** A bet given in the model's orientation, written on the user's row. */
  const onRow = (row: Row, leg: LegOut, key: LegKey): Row => ({ ...row, key: leg.home && row.home && leg.home.id !== row.home.id ? (FLIP[key] ?? key) : key, odds: "", raw: row.raw });

  const tryAlt = (leg: LegOut, key: LegKey) => {
    const next = rows.map((r, i) => (i === leg.index ? onRow(r, leg, key) : r));
    setRows(next);
    analyze(next);
  };

  const useVariant = (profile: string) => {
    const v = report?.variants.find((x) => x.profile === profile);
    if (!v || !report) return;
    const keep = new Map(v.legs.map((x) => [x.index, x]));
    const next = rows
      .map((r, i) => {
        const x = keep.get(i);
        if (!x) return null;
        return x.changed && x.key ? onRow(r, report.legs[i], x.key) : r;
      })
      .filter((r): r is Row => r !== null);
    setRows(next);
    analyze(next);
  };

  const save = () => {
    if (!report) return;
    const list = [{ id: String(Date.now()), at: new Date().toISOString(), report, rows, meta }, ...loadSaved()].slice(0, 15);
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(list));
      setSaved(list);
      setIsSaved(true);
      app.toast(t("saved"));
    } catch {
      app.toast(t("err_generic"));
    }
  };

  const toBetlog = async () => {
    if (!report) return;
    const stake = num(meta.stake);
    const odds = report.totalOdds;
    const label = (report.n === 1 ? report.legs[0].label : `Combiné ${report.n} sélections : ${report.legs.map((l) => l.label).join(" · ")}`).slice(0, 300);
    if (!stake || !odds) return app.toast(t("betlogFail"));
    const r = await fetch("/api/bets", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ label, stake, odds, bookmaker: meta.bookmaker || null }) }).catch(() => null);
    app.toast(t(r?.ok ? "addedBetlog" : "betlogFail"));
  };

  const restart = () => {
    setStage("capture");
    setRows([]);
    setReport(null);
    setPreview(null);
    setErr("");
  };

  if (!app.ready) return null;

  return (
    <div className="col sc">
      <header className="page-head">
        <Link href="/combo" className="sc-back faint">← {app.t("cc_title")}</Link>
        <h1>{t("title")}</h1>
        <p>{t("sub")}</p>
      </header>

      {!paid ? (
        <div className="lock-wrap">
          <div className="blurred" aria-hidden="true" inert>
            <Capture t={t} onImages={() => {}} onText={() => {}} busy />
          </div>
          <div className="lock-over">
            <div className="lock-box">
              <div style={{ color: "var(--accent-2)" }}>{Icon.lock()}</div>
              <h3>{t("lockTitle")}</h3>
              <p className="muted" style={{ fontSize: 13, margin: "6px 0 12px" }}>{t("lockText")}</p>
              {user ? (
                <button className="btn primary" onClick={() => app.openModal({ kind: "plans" })}>🔓 {app.t("goPremium")}</button>
              ) : (
                <button className="btn primary" onClick={() => app.openModal({ kind: "auth", mode: "signup" })}>{app.t("signup")}</button>
              )}
            </div>
          </div>
        </div>
      ) : (
        <>
          {err && <p className="sc-err card" role="alert">{err}</p>}
          {stage === "capture" && (
            <>
              <Capture t={t} busy={false} onImages={(list) => read({ images: list.map((i) => ({ data: i.data, type: i.type })) }, list[0])} onText={(text) => read({ text })} />
              {saved.length > 0 && (
                <section className="card">
                  <h3 className="sc-h3">{t("mySaved")}</h3>
                  <ul className="sc-saved">
                    {saved.map((s) => (
                      <li key={s.id}>
                        <div>
                          <b>{s.report.legs.map((l) => (l.home ? l.home.shortName ?? l.home.name : l.raw)).slice(0, 3).join(", ")}{s.report.n > 3 ? "…" : ""}</b>
                          <small className="faint">{new Date(s.at).toLocaleDateString(locale)} · {s.report.n} {t("selections")}{s.report.p != null ? ` · ${pcs(s.report.p)} %` : ""}</small>
                        </div>
                        <button className="btn sm" onClick={() => { setReport(s.report); setRows(s.rows); setMeta(s.meta); setIsSaved(true); setStage("result"); }}>{t("open")}</button>
                        <button className="icon-btn" aria-label={t("del")} onClick={() => { const l = saved.filter((x) => x.id !== s.id); setSaved(l); try { localStorage.setItem(SAVE_KEY, JSON.stringify(l)); } catch {} }}>×</button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </>
          )}
          {stage === "reading" && <Steps steps={READ_STEPS} done={done} t={t} preview={preview} />}
          {stage === "verify" && <Verify t={t} tt={app.t} locale={locale} rows={rows} setRows={setRows} meta={meta} setMeta={setMeta} onAnalyze={() => analyze()} onRestart={restart} busy={false} />}
          {stage === "analyzing" && <Steps steps={ANALYZE_STEPS} done={done} t={t} />}
          {stage === "result" && report && (
            <ReportView r={report} t={t} locale={locale} onTry={tryAlt} onVariant={useVariant} onSave={save} onBetlog={toBetlog} onRestart={restart} saved={isSaved} />
          )}
        </>
      )}
    </div>
  );
}
