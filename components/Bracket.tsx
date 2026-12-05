"use client";
import { useApp } from "./App";
import { Crest } from "./Crest";
import { pct } from "@/lib/locale";
import type { Bracket as BracketData, RoundKey, Slot, SlotSide } from "@/lib/bracket";
import type { Team } from "@/lib/types";

const ROUND_DICT: Record<string, string> = { po: "r_po", r128: "r_128", r64: "r_64", r32: "r_32", r16: "r_16", qf: "r_qf", sf: "r_sf", f: "r_f" };

export function roundLabel(t: (k: string, v?: Record<string, string | number>) => string, key: RoundKey): string {
  return ROUND_DICT[key] ? t(ROUND_DICT[key]) : t("r_k", { n: key.slice(1) });
}

/** Full knockout bracket: real ties with their legs, projected rounds with the likeliest clubs. */
export function BracketView({ data, byId, premium, onUnlock }: { data: BracketData; byId: Record<string, Team>; premium: boolean; onUnlock: () => void }) {
  const { t } = useApp();
  const p = (x: number) => (x < 0.005 ? "<1%" : x > 0.995 ? ">99%" : `${pct(x)}%`);

  const side = (s: SlotSide, slot: Slot) => {
    const tm = s.team ? byId[s.team] : undefined;
    if (!s.team) return <div className="tbd">{t("bk_tbd")}</div>;
    const sure = !slot.projected || s.p > 0.995;
    const won = slot.winner === s.team;
    const lost = slot.winner !== null && !won;
    // Aggregate of the legs played, from this club's side.
    const goals = slot.legs.filter((l) => l.hs !== null).reduce((g, l) => g + (l.homeId === s.team ? l.hs! : l.as!), 0);
    const played = slot.legs.some((l) => l.hs !== null);
    return (
      <div className={won || (premium && slot.winner === null && s.win > 0.5) ? "fav" : undefined} style={{ opacity: lost ? 0.5 : 1 }} title={sure ? undefined : t("bk_likely", { p: pct(s.p) })}>
        {tm ? <Crest team={tm} size={16} /> : null}
        <span style={{ overflowWrap: "anywhere", lineHeight: 1.25, fontWeight: won ? 700 : 400, fontStyle: sure ? "normal" : "italic" }}>
          {tm?.name ?? s.team}
        </span>
        {played && <b className="num" style={{ marginLeft: "auto" }}>{goals}</b>}
        {slot.winner === null && premium && (
          <span className="p" style={played ? { marginLeft: 6 } : undefined}>{p(s.win)}</span>
        )}
        {slot.winner === null && !premium && <span className="p" style={played ? { marginLeft: 6 } : undefined}>🔒</span>}
        {won && <span className="p" style={played ? { marginLeft: 6 } : undefined}>✓</span>}
      </div>
    );
  };

  const last = data.rounds.length - 1;
  return (
    <>
      <section className="card">
        <h2 className="sec-title">🏆 {t("bracket")}<small>{data.runs.toLocaleString()} {t("sims")}</small></h2>
        <div className="bracket">
          {data.rounds.map((r, ri) => (
            <div className="round" key={r.key + ri}>
              <h4>{roundLabel(t, r.key)}</h4>
              <div className="slots">
                {r.slots.map((s) => (
                  <div className="slot" key={s.id} style={s.projected ? { borderStyle: "dashed" } : undefined}>
                    {side(s.a, s)}
                    {side(s.b, s)}
                    {s.legs.length > 1 && (
                      <div className="faint num" style={{ fontSize: 10.5, justifyContent: "center" }}>
                        {s.legs.map((l) => (l.hs !== null ? `${byId[l.homeId]?.name ?? ""} ${l.hs}-${l.as}` : "—")).join(" · ")}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
        <p className="faint" style={{ fontSize: 11.5, margin: "10px 0 0" }}>{t("bk_note")}</p>
        {!premium && (
          <div className="row" style={{ gap: 10, marginTop: 10, flexWrap: "wrap" }}>
            <span className="muted" style={{ fontSize: 13 }}>🔒 {t("bk_lock")}</span>
            <button className="btn primary" onClick={onUnlock}>{t("goPremium")}</button>
          </div>
        )}
      </section>

      {premium && (
        <section className="card">
          <h2 className="sec-title">📈 {t("bk_reach")}</h2>
          <div className="tbl-wrap">
            <table>
              <thead>
                <tr>
                  <th className="team">{t("t_teams")}</th>
                  {data.rounds.slice(1).map((r, i) => <th key={r.key + i}>{roundLabel(t, r.key)}</th>)}
                  <th>{t("bk_cup")}</th>
                </tr>
              </thead>
              <tbody>
                {data.teams.filter((x) => x.reach[last] > 0 || x.reach.slice(1).some((v) => v > 0.005)).slice(0, 32).map((x) => (
                  <tr key={x.teamId}>
                    <td className="team"><div><Crest team={byId[x.teamId]} size={20} />{byId[x.teamId]?.name ?? x.teamId}</div></td>
                    {x.reach.slice(1).map((v, i) => <td key={i}>{v < 0.005 ? "–" : p(v)}</td>)}
                    <td className="pts">{x.win < 0.005 ? "–" : p(x.win)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}
