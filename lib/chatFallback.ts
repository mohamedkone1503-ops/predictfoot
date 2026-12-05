// Rule-based answers used when Claude is not configured.
import type { Prediction } from "./engine";
import { pct, type Locale } from "./locale";

export function fallbackAnswer(P: Prediction, q: string, locale: Locale): string {
  const H = P.home.name;
  const A = P.away.name;
  const s = q.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const has = (...w: string[]) => w.some((x) => s.includes(x));
  const sc = P.scores;
  const fav = P.pH > P.pA ? H : A;
  const L = {
    fr: { score: `Score le plus probable : ${sc[0].s} (${pct(sc[0].p)} %), puis ${sc[1].s} et ${sc[2].s}.`, goals: `Buts attendus : ${P.lh.toFixed(2)} pour ${H}, ${P.la.toFixed(2)} pour ${A}. Plus de 2,5 buts : ${pct(P.over["2.5"])} %.`, btts: `Les deux équipes marquent : ${pct(P.btts)} %.`, fav: `${fav} part favori : ${pct(Math.max(P.pH, P.pA))} % contre ${pct(Math.min(P.pH, P.pA))} %, nul à ${pct(P.pD)} %.`, form: `Sur 5 matchs : ${H} ${P.form.h.w}V-${P.form.h.d}N-${P.form.h.l}D, ${A} ${P.form.a.w}V-${P.form.a.d}N-${P.form.a.l}D.`, h2h: `Face-à-face connus : ${P.hw} victoire(s) ${H}, ${P.aw} ${A}, sur ${P.h2h.length} matchs.`, def: `Encaissés par match : ${H} ${P.rates.h.ga.toFixed(2)}, ${A} ${P.rates.a.ga.toFixed(2)}.`, inj: "Je n'ai pas de données sur les blessures et les compositions.", d0: "Je peux répondre sur le score probable, les buts, les deux équipes qui marquent, le favori, la forme, les face-à-face ou les défenses." },
    en: { score: `Most likely score: ${sc[0].s} (${pct(sc[0].p)}%), then ${sc[1].s} and ${sc[2].s}.`, goals: `Expected goals: ${P.lh.toFixed(2)} for ${H}, ${P.la.toFixed(2)} for ${A}. Over 2.5 goals: ${pct(P.over["2.5"])}%.`, btts: `Both teams to score: ${pct(P.btts)}%.`, fav: `${fav} are favourites: ${pct(Math.max(P.pH, P.pA))}% vs ${pct(Math.min(P.pH, P.pA))}%, draw ${pct(P.pD)}%.`, form: `Last 5: ${H} ${P.form.h.w}W-${P.form.h.d}D-${P.form.h.l}L, ${A} ${P.form.a.w}W-${P.form.a.d}D-${P.form.a.l}L.`, h2h: `Known head-to-head: ${P.hw} win(s) for ${H}, ${P.aw} for ${A}, over ${P.h2h.length} games.`, def: `Conceded per game: ${H} ${P.rates.h.ga.toFixed(2)}, ${A} ${P.rates.a.ga.toFixed(2)}.`, inj: "I have no injury or line-up data.", d0: "I can answer on the likely score, goals, both teams to score, the favourite, form, head-to-head or defences." },
    es: { score: `Marcador más probable: ${sc[0].s} (${pct(sc[0].p)} %), luego ${sc[1].s} y ${sc[2].s}.`, goals: `Goles esperados: ${P.lh.toFixed(2)} para ${H}, ${P.la.toFixed(2)} para ${A}. Más de 2,5: ${pct(P.over["2.5"])} %.`, btts: `Ambos marcan: ${pct(P.btts)} %.`, fav: `${fav} es favorito: ${pct(Math.max(P.pH, P.pA))} % frente a ${pct(Math.min(P.pH, P.pA))} %, empate ${pct(P.pD)} %.`, form: `Últimos 5: ${H} ${P.form.h.w}G-${P.form.h.d}E-${P.form.h.l}P, ${A} ${P.form.a.w}G-${P.form.a.d}E-${P.form.a.l}P.`, h2h: `Cara a cara conocido: ${P.hw} victoria(s) de ${H}, ${P.aw} de ${A}, en ${P.h2h.length} partidos.`, def: `Encajados por partido: ${H} ${P.rates.h.ga.toFixed(2)}, ${A} ${P.rates.a.ga.toFixed(2)}.`, inj: "No tengo datos de lesiones ni alineaciones.", d0: "Puedo responder sobre marcador, goles, ambos marcan, favorito, forma, cara a cara o defensas." },
  }[locale];
  if (has("score", "resultat", "marcador", "result")) return L.score;
  if (has("btts", "deux equipes", "both", "ambos")) return L.btts;
  if (has("but", "goal", "gol", "xg", "over", "plus de", "under", "moins")) return L.goals;
  if (has("favori", "favourite", "favorite", "gagn", "win", "ganar", "nul", "draw", "empate")) return L.fav;
  if (has("forme", "form", "forma", "dynamique")) return L.form;
  if (has("face", "h2h", "historique", "head", "cara", "confront")) return L.h2h;
  if (has("defens", "encaiss", "concede", "encaj")) return L.def;
  if (has("bless", "injur", "lesion", "compo", "lineup", "alinea", "absent")) return L.inj;
  return L.d0;
}
