"use client";
import { TeamField } from "@/components/TeamField";
import { LEG_KEYS } from "@/lib/combos";
import type { SelKey } from "@/lib/scan/coupon";
import type { MatchStatus } from "@/lib/scan/identify";
import type { Team } from "@/lib/types";
import type { ScanT } from "./strings";

export interface Row {
  id: number;
  home: Team | null;
  away: Team | null;
  status: MatchStatus;
  confirmed: boolean;
  key: SelKey | "";
  scorer: string;
  odds: string;
  raw: string; // what the ticket says
  legible: boolean;
  date: string | null;
}

export interface Meta {
  bookmaker: string;
  stake: string;
  totalOdds: string;
  potentialWin: string;
  currency: string | null;
  shownCount: number | null;
  issues: string[];
}

export const rowReady = (r: Row) => !!r.home && !!r.away && r.home.id !== r.away.id && (r.status === "ok" || r.confirmed) && r.key !== "" && (r.key !== "scorer" || r.scorer.trim().length > 1);

const fmtDate = (d: string | null, locale: string) => (d ? new Date(d).toLocaleString(locale, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : null);

export function Verify({ t, tt, locale, rows, setRows, meta, setMeta, onAnalyze, onRestart, busy }: {
  t: ScanT;
  tt: (k: string, v?: Record<string, string | number>) => string;
  locale: string;
  rows: Row[];
  setRows(r: Row[]): void;
  meta: Meta;
  setMeta(m: Meta): void;
  onAnalyze(): void;
  onRestart(): void;
  busy: boolean;
}) {
  const upd = (id: number, p: Partial<Row>) => setRows(rows.map((r) => (r.id === id ? { ...r, ...p } : r)));
  const ready = rows.length > 0 && rows.every(rowReady);
  const field = (k: keyof Pick<Meta, "bookmaker" | "stake" | "totalOdds" | "potentialWin">, label: string, mode: "text" | "decimal") => (
    <label className={`sc-meta-f ${meta[k] ? "" : "sc-blank"}`}>
      <span>{label}</span>
      <input inputMode={mode} value={meta[k]} placeholder={t("unknown")} onChange={(e) => setMeta({ ...meta, [k]: e.target.value.slice(0, 40) })} />
    </label>
  );

  return (
    <div className="sc-verify">
      <header className="sc-sec-head">
        <h2>{t("verifyTitle")}</h2>
        <p className="muted">{t("verifySub")}</p>
      </header>

      <section className="card sc-meta">
        {field("bookmaker", t("bookmaker"), "text")}
        {field("stake", t("stake") + (meta.currency ? ` (${meta.currency})` : ""), "decimal")}
        {field("totalOdds", t("totalOdds"), "decimal")}
        {field("potentialWin", t("potentialWin"), "decimal")}
      </section>

      {meta.shownCount != null && meta.shownCount !== rows.length && <p className="sc-warn">⚠ {t("shownMismatch", { n: meta.shownCount, m: rows.length })}</p>}
      {meta.issues.map((i, k) => <p key={k} className="sc-warn">⚠ {i}</p>)}

      <ul className="sc-rows">
        {rows.map((r, i) => {
          const st = !r.home || !r.away || r.home.id === r.away.id ? "missing" : r.status === "ok" || r.confirmed ? "ok" : "check";
          return (
            <li key={r.id} className={`card sc-row st-${st}`} style={{ animationDelay: `${i * 60}ms` }}>
              <div className="sc-row-top">
                <span className="sc-num">{i + 1}</span>
                <span className={`sc-badge st-${st}`}>{t(st === "ok" ? "st_ok" : st === "check" ? "st_check" : "st_missing")}</span>
                {r.date && st === "ok" && <small className="faint">{fmtDate(r.date, locale)}</small>}
                <button className="icon-btn sc-x" aria-label={t("remove")} onClick={() => setRows(rows.filter((x) => x.id !== r.id))}>×</button>
              </div>
              {r.raw && (
                <p className="sc-raw">
                  <span className="faint">{t("readOn")} :</span> {r.raw} {!r.legible && <span className="sc-warn-i">⚠</span>}
                </p>
              )}
              <div className="sc-teams">
                <TeamField id={`sc-h-${r.id}`} placeholder={t("home")} value={r.home} onPick={(x) => upd(r.id, { home: x, confirmed: !!x, date: null })} />
                <span className="faint">vs</span>
                <TeamField id={`sc-a-${r.id}`} placeholder={t("away")} value={r.away} onPick={(x) => upd(r.id, { away: x, confirmed: !!x, date: null })} />
              </div>
              {st === "missing" && <p className="sc-help">{t("missingHelp")}</p>}
              {st === "check" && (
                <label className="sc-help sc-confirm">
                  <input type="checkbox" checked={r.confirmed} onChange={(e) => upd(r.id, { confirmed: e.target.checked })} />
                  <span>{t("checkHelp")} <b>{t("confirm")}</b></span>
                </label>
              )}
              <div className="sc-pick">
                <label className={`sc-select ${r.key === "" ? "sc-blank" : ""}`}>
                  <span className="faint">{t("market")}</span>
                  <select value={r.key} onChange={(e) => upd(r.id, { key: e.target.value as SelKey | "" })}>
                    <option value="" disabled>{t("marketPick")}</option>
                    {LEG_KEYS.map((k) => (
                      <option key={k} value={k}>{tt(`cb_${k}`, { h: r.home?.name ?? t("home"), a: r.away?.name ?? t("away") })}</option>
                    ))}
                    <option value="scorer">{t("scorer")}</option>
                    <option value="other">{t("other")}</option>
                  </select>
                </label>
                <label className={`sc-odds ${r.odds ? "" : "sc-blank"}`}>
                  <span className="faint">{t("odds")}</span>
                  <input inputMode="decimal" value={r.odds} placeholder={t("unknown")} onChange={(e) => upd(r.id, { odds: e.target.value.slice(0, 8) })} />
                </label>
              </div>
              {r.key === "scorer" && (
                <input className="sc-input" value={r.scorer} placeholder={t("scorerName")} onChange={(e) => upd(r.id, { scorer: e.target.value.slice(0, 60) })} />
              )}
            </li>
          );
        })}
      </ul>

      <button
        className="btn sc-add"
        onClick={() => setRows([...rows, { id: Date.now(), home: null, away: null, status: "missing", confirmed: true, key: "", scorer: "", odds: "", raw: "", legible: true, date: null }])}
        disabled={rows.length >= 20}
      >
        ＋ {t("addSel")}
      </button>

      <div className="sc-cta">
        {!ready && rows.length > 0 && <p className="sc-help">{t("fixFirst")}</p>}
        <button className="btn primary block" disabled={!ready || busy} onClick={onAnalyze}>✨ {t("analyze")}</button>
        <button className="btn block sc-ghost" onClick={onRestart}>↺ {t("restart")}</button>
      </div>
    </div>
  );
}
