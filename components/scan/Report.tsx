"use client";
import { useState } from "react";
import { Crest } from "@/components/Crest";
import { CountUp } from "@/components/CountUp";
import { Icon } from "@/components/icons";
import type { LegKey } from "@/lib/combos";
import type { LegOut, ScanReport } from "@/lib/scan/analyze";
import type { Risk } from "@/lib/scan/risk";
import type { ScanT } from "./strings";

export const RISK_COLOR: Record<Risk, string> = { low: "#34d399", moderate: "#38bdf8", high: "#f87171", insufficient: "#94a3b8" };

/** Percent with one decimal under 10 %, "< 0,1" for tiny chances. */
export const pcs = (p: number) => (p < 0.001 ? "< 0,1" : p < 0.1 ? (p * 100).toFixed(1).replace(".", ",") : String(Math.round(p * 100)));

export type Report = ScanReport & { verdict: { text: string; source: "claude" | "template" } };

export function RiskPill({ r, t }: { r: Risk; t: ScanT }) {
  return <span className="sc-risk" style={{ ["--rc" as string]: RISK_COLOR[r] }}>{t(`risk_${r}`)}</span>;
}

function Gauge({ p, risk, ceiling, t }: { p: number | null; risk: Risk; ceiling: boolean; t: ScanT }) {
  const pc = p == null ? 0 : Math.round(p * 100);
  return (
    <div className="cc-gauge sc-gauge" style={{ ["--p" as string]: Math.max(2, pc), ["--tier" as string]: RISK_COLOR[risk] }}>
      <svg viewBox="0 0 36 36" aria-hidden="true">
        <circle className="g-bg" cx="18" cy="18" r="15.9155" pathLength={100} />
        {p != null && <circle className="g-fg" cx="18" cy="18" r="15.9155" pathLength={100} />}
      </svg>
      <b>
        {p == null ? "—" : (
          <>
            {ceiling && <small className="sc-le">≤</small>}
            {p < 0.1 ? pcs(p) : <CountUp to={pc} />}
            <small>%</small>
          </>
        )}
      </b>
    </div>
  );
}

export function ReportView({ r, t, locale, onTry, onVariant, onSave, onBetlog, onRestart, saved }: {
  r: Report;
  t: ScanT;
  locale: string;
  onTry?(leg: LegOut, key: LegKey): void;
  onVariant?(profile: string): void;
  onSave?(): void;
  onBetlog?(): void;
  onRestart?(): void;
  saved?: boolean;
}) {
  const [tab, setTab] = useState<"keep" | "optimize" | "variants">("keep");
  const risky = r.legs.filter((l) => l.alternatives.length);
  const fmtDate = (d: string | null) => (d ? new Date(d).toLocaleString(locale, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : null);
  const name = (l: LegOut) => (l.home && l.away ? `${l.home.name} – ${l.away.name}` : l.raw);

  return (
    <div className="sc-report">
      {/* 1. summary */}
      <section className="card sc-hero" style={{ ["--tier" as string]: RISK_COLOR[r.risk] }}>
        <div className="sc-hero-top">
          <Gauge p={r.p} risk={r.risk} ceiling={!r.complete} t={t} />
          <div className="sc-hero-main">
            <small className="faint">{t("comboChance")}</small>
            <RiskPill r={r.risk} t={t} />
            {r.p == null && <p className="muted sc-small">{t("noFigureSub")}</p>}
            {r.p != null && !r.complete && <p className="muted sc-small">{t("ceiling")} {pcs(r.p)} %</p>}
            <div className="sc-kpis">
              <div><b className="num">{r.n}</b><small>{t("selections")}</small></div>
              <div><b className="num">{r.totalOdds ? r.totalOdds.toFixed(2) : "—"}</b><small>{t("totalOdds")}{r.totalOddsComputed ? ` · ${t("computedOdds")}` : ""}</small></div>
              <div><b className="num">{r.impliedCombo != null ? `${pcs(r.impliedCombo)} %` : "—"}</b><small>{t("bookImplied")}</small></div>
            </div>
          </div>
        </div>
        <div className="sc-hero-meta faint">
          <span>{t("analysedOf", { a: r.analysed, n: r.n })}</span>
          {r.bookmaker && <span>{r.bookmaker}</span>}
          {r.stake != null && <span>{t("stake")} {r.stake.toLocaleString(locale)}{r.currency ? ` ${r.currency}` : ""}</span>}
          {r.potentialWin != null && <span>{t("potentialWin")} {r.potentialWin.toLocaleString(locale)}{r.currency ? ` ${r.currency}` : ""}</span>}
        </div>
        {r.p != null && r.naiveP != null && Math.abs(r.naiveP - r.p) >= 0.005 && <p className="sc-note">{t("naive", { p: pcs(r.naiveP) })}</p>}
        <div className="sc-ws">
          {r.weakest != null && (
            <div className="sc-ws-i weak">
              <small>⚠ {t("weakest")}</small>
              <b>{r.legs[r.weakest].label}</b>
              <span className="faint">{name(r.legs[r.weakest])}</span>
            </div>
          )}
          {r.strongest != null && (
            <div className="sc-ws-i strong">
              <small>★ {t("strongest")}</small>
              <b>{r.legs[r.strongest].label}</b>
              <span className="faint">{name(r.legs[r.strongest])}</span>
            </div>
          )}
        </div>
      </section>

      {/* 2. AI verdict */}
      <section className="card sc-verdict">
        <div className="row" style={{ gap: 8, marginBottom: 8 }}>
          <span className="cc-ai-dot">{Icon.chat({ size: 14 })}</span>
          <b>{t("verdict")}</b>
          {r.verdict.source === "claude" && <span className="pill">{t("ai")}</span>}
        </div>
        <p className="sc-verdict-t">{r.verdict.text}</p>
      </section>

      {r.factors.length > 0 && (
        <section className="card">
          <h3 className="sc-h3">{t("factors")}</h3>
          <ul className="sc-list bad">{r.factors.map((f, i) => <li key={i}>{f}</li>)}</ul>
        </section>
      )}

      {/* 3. one card per match */}
      <h3 className="sc-h3 sc-out">{t("perMatch")}</h3>
      <ul className="sc-legs">
        {r.legs.map((l) => (
          <li key={l.index} className="card sc-leg" style={{ ["--rc" as string]: RISK_COLOR[l.risk], animationDelay: `${l.index * 70}ms` }}>
            <div className="sc-leg-head">
              <div className="sc-crests">
                {l.home && <Crest team={l.home} size={26} />}
                {l.away && <Crest team={l.away} size={26} />}
              </div>
              <div className="sc-leg-t">
                <b>{name(l)}</b>
                <small className="faint">{fmtDate(l.date) ?? ""}</small>
              </div>
              <RiskPill r={l.risk} t={t} />
            </div>
            <div className="sc-bet">
              <span className="sc-bet-l">{l.label}</span>
              {l.odds != null && <span className="sc-odd num">@ {l.odds.toFixed(2)}</span>}
            </div>
            {l.raw && l.raw !== l.label && <small className="faint sc-rawsm">{l.raw}</small>}

            {l.p == null ? (
              <p className="sc-insuf">ⓘ {l.why ?? t("risk_insufficient")}</p>
            ) : (
              <>
                <div className="sc-bars">
                  <div className="sc-bar-row">
                    <span>{t("model")}</span>
                    <div className="sc-bar"><i style={{ width: `${Math.round(l.p * 100)}%` }} /></div>
                    <b className="num">{pcs(l.p)} %</b>
                  </div>
                  {l.implied != null && (
                    <div className="sc-bar-row mk">
                      <span>{t("implied")}</span>
                      <div className="sc-bar"><i style={{ width: `${Math.round(l.implied * 100)}%` }} /></div>
                      <b className="num">{pcs(l.implied)} %</b>
                    </div>
                  )}
                </div>
                <div className="sc-chips">
                  {l.edge != null && (
                    <span className={`sc-chip ${l.edge >= 0 ? "good" : "bad"}`}>{t("edge")} {l.edge >= 0 ? "+" : "−"}{Math.abs(Math.round(l.edge * 100))} pts</span>
                  )}
                  {l.fair != null && <span className="sc-chip">{t("fair")} {l.fair.toFixed(2)}</span>}
                  <span className={`sc-chip rel-${l.reliability}`}>{t("reliability")} : {t(`rel_${l.reliability}`)} · {t("matchesData", { n: l.sample })}</span>
                </div>
              </>
            )}

            {(l.pros.length > 0 || l.cons.length > 0) && (
              <div className="sc-pc">
                {l.pros.length > 0 && (
                  <div>
                    <small className="faint">{t("pros")}</small>
                    <ul className="sc-list good">{l.pros.map((x, i) => <li key={i}>{x}</li>)}</ul>
                  </div>
                )}
                {l.cons.length > 0 && (
                  <div>
                    <small className="faint">{t("cons")}</small>
                    <ul className="sc-list bad">{l.cons.map((x, i) => <li key={i}>{x}</li>)}</ul>
                  </div>
                )}
              </div>
            )}
            {l.p != null && !l.pros.length && !l.cons.length && <p className="faint sc-small">{t("noProsCons")}</p>}

            {l.stats.length > 0 && (
              <details className="sc-stats">
                <summary>{t("stats")}</summary>
                <dl>
                  {l.stats.map((s, i) => (
                    <div key={i}><dt>{s.label}</dt>{s.value && <dd className="num">{s.value}</dd>}</div>
                  ))}
                </dl>
              </details>
            )}
          </li>
        ))}
      </ul>

      {/* 4. keep / optimise / new version */}
      <section className="card sc-actions">
        <div className="sc-tabs" role="tablist">
          {(["keep", "optimize", "variants"] as const).map((k) => (
            <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>
              {t(k === "keep" ? "tabKeep" : k === "optimize" ? "tabOptimize" : "tabVariants")}
            </button>
          ))}
        </div>

        {tab === "keep" && (
          <div className="sc-tab">
            <p className="muted">{t("keepText")}</p>
            <ul className="sc-mini">
              {r.legs.map((l) => (
                <li key={l.index}>
                  <span>{l.label}<small className="faint"> · {name(l)}</small></span>
                  <span className="num">{l.odds != null ? `@ ${l.odds.toFixed(2)}` : ""}</span>
                  <RiskPill r={l.risk} t={t} />
                </li>
              ))}
            </ul>
          </div>
        )}

        {tab === "optimize" && (
          <div className="sc-tab">
            <p className="muted">{t("optimizeText")}</p>
            {!risky.length && <p className="sc-help">{t("optimizeNone")}</p>}
            {risky.map((l) => (
              <div key={l.index} className="sc-opti">
                <div className="sc-opti-h">
                  <b>{name(l)}</b>
                  <RiskPill r={l.risk} t={t} />
                </div>
                {l.alternatives.map((a) => (
                  <div key={a.key} className="sc-alt">
                    <div className="sc-alt-t">
                      <span><s className="faint">{l.label}</s> → <b>{a.label}</b></span>
                      <small className="faint">{t("realRecord", { h: a.record.hits, n: a.record.n })} · {t("fair")} {a.fair.toFixed(2)}</small>
                      {a.comboP != null && r.p != null && <small className="sc-up">{t("couponAfter", { a: pcs(r.p), b: pcs(a.comboP) })}</small>}
                    </div>
                    <span className="num sc-alt-p">{pcs(l.p ?? 0)} % → <b>{pcs(a.p)} %</b></span>
                    {onTry && <button className="btn sm" onClick={() => onTry(l, a.key)}>{t("altApply")}</button>}
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}

        {tab === "variants" && (
          <div className="sc-tab">
            <p className="muted">{t("variantsText")}</p>
            <div className="sc-variants">
              {r.variants.map((v) => (
                <div key={v.profile} className={`sc-var v-${v.profile}`} style={{ ["--rc" as string]: RISK_COLOR[v.risk] }}>
                  <div className="sc-var-h">
                    <b>{t(v.profile === "prudent" ? "v_prudent" : v.profile === "balanced" ? "v_balanced" : "v_bold")}</b>
                    <RiskPill r={v.risk} t={t} />
                  </div>
                  <div className="sc-var-k">
                    <div><b className="num">{pcs(v.p)} %</b><small>{t("comboChance")}</small></div>
                    <div><b className="num">{v.fair.toFixed(2)}</b><small>{t("theoretical")}</small></div>
                  </div>
                  <ul>
                    {v.legs.map((x) => (
                      <li key={x.index} className={x.changed ? "chg" : ""}>
                        <span>{x.label}{x.changed && <em> · {t("changed")}</em>}</span>
                        <span className="num faint">{pcs(x.p)} %</span>
                      </li>
                    ))}
                  </ul>
                  {v.skipped > 0 && <small className="faint">{t("skipped", { k: v.skipped })}</small>}
                  {onVariant && v.legs.some((x) => x.changed) && <button className="btn sm block" onClick={() => onVariant(v.profile)}>{t("useVariant")}</button>}
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* 5. limits and method */}
      <section className="card">
        <h3 className="sc-h3">{t("limits")}</h3>
        <ul className="sc-list">{r.limitations.map((x, i) => <li key={i}>{x}</li>)}</ul>
        <details className="sc-stats">
          <summary>{t("method")}</summary>
          <p className="muted sc-small">{t("methodText")}</p>
          <p className="muted sc-small">{t("riskRules")}</p>
        </details>
      </section>

      <div className="sc-cta">
        {onSave && <button className="btn primary block" onClick={onSave} disabled={saved}>{saved ? `✓ ${t("saved")}` : `💾 ${t("save")}`}</button>}
        {onBetlog && <button className="btn block" onClick={onBetlog}>📒 {t("toBetlog")}</button>}
        {onRestart && <button className="btn block sc-ghost" onClick={onRestart}>↺ {t("restart")}</button>}
      </div>
      <p className="faint sc-small" style={{ textAlign: "center" }}>{t("disclaimer")}</p>
    </div>
  );
}
