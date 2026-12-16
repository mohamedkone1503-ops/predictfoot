"use client";
// "Yesterday's results": a scrolling ticker of the matches our model called right before
// kick-off on the last match day, with the real score. Shown on the landing page and in the
// app. Real data only (/api/results/last); hidden when there is nothing to show.
import { useEffect, useState } from "react";
import { useApp } from "./App";
import { Crest } from "./Crest";
import { compLabel, fmtTime } from "./format";
import { LOCALE_TAG } from "@/lib/locale";
import type { LastResultsOut } from "@/lib/service";

type Item = LastResultsOut["results"][number];

export function ResultsTicker({ compact = false }: { compact?: boolean }) {
  const { t, locale } = useApp();
  const [data, setData] = useState<LastResultsOut | null>(null);
  useEffect(() => {
    fetch("/api/results/last").then((r) => (r.ok ? r.json() : null)).then((j) => (j && Array.isArray(j.results) ? setData(j) : null), () => null);
  }, []);
  const list = (data?.results ?? []).filter((r) => r.hit);
  if (!data?.day || !list.length) return null;

  const paris = (ms: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date(ms));
  const title = data.day === paris(Date.now() - 864e5)
    ? t("rt_yesterday")
    : t("rt_last", { d: new Date(`${data.day}T12:00:00Z`).toLocaleDateString(LOCALE_TAG[locale], { weekday: "long", day: "numeric", month: "long" }) });
  const pick = (r: Item) =>
    r.cover[0] === 0 && r.cover[1] === 1 ? t("rt_orDraw", { t: r.home.name }) : r.cover[0] === 1 ? t("rt_orDraw", { t: r.away.name }) : t("rt_either", { a: r.home.name, b: r.away.name });
  // Slow enough to read: about 5 seconds per card.
  const secs = Math.max(20, list.length * 5);

  const card = (r: Item, k: string, hidden: boolean) => (
    <article key={k} className="rt-card" aria-hidden={hidden || undefined}>
      <header>
        <span>{compLabel(locale, r.comp)} · {fmtTime(locale, r.date)}</span>
        <span className="rt-badge">✓ {t("rt_hit")}</span>
      </header>
      <div className="rt-teams">
        <span><Crest team={r.home} size={18} /> <i>{r.home.name}</i></span>
        <b className="num">{r.hs}-{r.as}</b>
        <span><i>{r.away.name}</i> <Crest team={r.away} size={18} /></span>
      </div>
      <dl>
        <div><dt>{t("rt_pick")}</dt><dd>{pick(r)} <small className="num">{Math.round(r.p * 100)} %</small></dd></div>
        <div><dt>{t("rt_scores")}</dt><dd className="num">{(r.scores ?? []).join(` ${t("or")} `)}</dd></div>
      </dl>
    </article>
  );

  return (
    <section className={`rt${compact ? " compact card" : ""}`} aria-label={title}>
      <div className="rt-head">
        <span className="rt-title">✅ {title}</span>
      </div>
      <div className="rt-viewport">
        {/* Two copies side by side so the loop never shows a gap; the second is for the eyes only. */}
        <div className="rt-track" style={{ animationDuration: `${secs}s` }}>
          {list.map((r) => card(r, r.id, false))}
          {list.map((r) => card(r, `${r.id}-2`, true))}
        </div>
      </div>
      <p className="rt-note">{t("rt_note")}</p>
    </section>
  );
}
