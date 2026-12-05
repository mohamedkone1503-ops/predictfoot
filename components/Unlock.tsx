"use client";
// The subscription window shown to free accounts after the readable top of an analysis.
// Every number on it is real: the count of probabilities computed for this match, the real
// kick-off countdown, the measured hit rate of our safe picks, and the visitor's own price.
import { useEffect, useMemo, useState } from "react";
import { useApp } from "./App";
import { Crest } from "./Crest";
import { ModalFrame } from "./Modals";
import { PRICES, fcfa, offerFor, type VisitorOffer } from "@/lib/plans";
import { probabilityCount } from "@/lib/markets";
import type { Prediction } from "@/lib/engine";

type Accuracy = { matches: number; safe: { hits: number; total: number; pct: number | null } };

function useCountdown(iso: string | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!iso) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [iso]);
  if (!iso) return null;
  const ms = Date.parse(iso) - now;
  if (!(ms > 0)) return null;
  const s = Math.floor(ms / 1000);
  return { d: Math.floor(s / 86400), h: Math.floor((s % 86400) / 3600), m: Math.floor((s % 3600) / 60), s: s % 60 };
}

export function UnlockSheet({ P, onClose }: { P: Prediction; onClose(): void }) {
  const app = useApp();
  const { t, locale } = app;
  const [offer, setOffer] = useState<VisitorOffer>({ ...offerFor({}), affiliate: null, promoLabel: null, promoUntil: null });
  const [acc, setAcc] = useState<Accuracy | null>(null);
  useEffect(() => {
    fetch("/api/offer", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((o) => o && setOffer(o), () => {});
    fetch("/api/accuracy").then((r) => (r.ok ? r.json() : null)).then((a) => a && setAcc(a), () => {});
  }, []);
  const n = useMemo(() => probabilityCount(P.scores.length), [P.scores.length]);
  const cd = useCountdown(P.fixture && !P.finished ? P.fixture.date : null);
  const m = offer.monthly;
  const perDay = Math.round(m.price / 30);
  const two = (x: number) => String(x).padStart(2, "0");
  const items: [string, string][] = [
    ["🎯", t("ul_score", { k: Math.max(0, P.scores.length - 1) })],
    ["📊", t("ul_probs", { n })],
    ["🔮", t("ul_scen")],
    ["🎟️", t("ul_combos")],
    ["👟", t("ul_players")],
    ["🛡️", t("ul_rel")],
    ["💬", t("ul_ai")],
  ];
  const go = () => {
    onClose();
    app.openModal({ kind: "plans" });
  };
  return (
    <ModalFrame onClose={onClose}>
      <div className="ul">
        <div className="ul-match">
          <Crest team={P.home} size={38} />
          <span className="ul-vs">VS</span>
          <Crest team={P.away} size={38} />
        </div>
        <p className="ul-ready">✅ {t("ul_ready")}</p>
        <h2 className="ul-title">{t("ul_title", { h: P.home.name, a: P.away.name })}</h2>

        <div className="ul-teaser" aria-hidden="true">
          <div><small>{t("ul_tScore")}</small><b>? - ?</b></div>
          <div><small>{t("ul_tWinner")}</small><b className="ul-blur">██████</b></div>
          <div><small>{t("ul_tBet")}</small><b className="ul-blur">████ ███</b></div>
        </div>

        {cd && (
          <div className="ul-cd" role="timer">
            <span>⏱️ {t("ul_kickoff")}</span>
            <b className="num">
              {cd.d > 0 && <>{cd.d}{locale === "fr" ? "j" : "d"} </>}
              {two(cd.h)}h {two(cd.m)}m {two(cd.s)}s
            </b>
          </div>
        )}

        <div className="ul-price">
          {m.was && <s>{fcfa(m.was)}</s>}
          <b>{fcfa(m.price)}</b>
          <small>{t("perMonth")}</small>
        </div>
        {m.why === "affiliate" && offer.affiliate && <p className="ul-tag">🤝 {t("o_aff", { c: offer.affiliate.code })}</p>}
        {m.why === "promo" && <p className="ul-tag">🎉 {offer.promoLabel || t("o_promo")}</p>}
        <p className="ul-sub"><span>{t("ul_perDay", { p: fcfa(perDay) })}</span> · <span>{t("ul_year", { p: fcfa(PRICES.annual), m: fcfa(offer.annual.perMonth) })}</span></p>

        <button className="btn primary block ul-cta" onClick={go}>🔓 {t("ul_cta")}</button>
        <p className="faint ul-foot">{t("ul_noCommit")}</p>

        <p className="ul-what">{t("u_whatUnlock")}</p>
        <ul className="ul-list">
          {items.map(([i, x]) => (
            <li key={x}><span>{i}</span>{x}</li>
          ))}
        </ul>

        {acc && acc.safe.pct != null && acc.safe.total > 0 && (
          <p className="ul-proof">
            🏆 {t("ul_proof", { p: String(acc.safe.pct).replace(".", locale === "en" ? "." : ","), h: acc.safe.hits, n: acc.safe.total })}
          </p>
        )}

        <button className="btn primary block" onClick={go}>🔓 {t("ul_cta")}</button>
        <button className="linkbtn ul-later" onClick={onClose}>{t("ul_later")}</button>
      </div>
    </ModalFrame>
  );
}
