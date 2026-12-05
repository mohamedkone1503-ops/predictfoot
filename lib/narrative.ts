// Template narrative (original wording). Used when Claude is not configured,
// and as an instant first draft while the AI analysis streams in.
import { hashStr, type Form, type Prediction } from "./engine";
import { pct, type Locale } from "./locale";

export interface Analysis {
  summary: string;
  scenario: string[];
  alternatives: { title: string; detail: string }[];
  source: "claude" | "template";
  news?: boolean; // Claude checked recent news with web search
  combos?: string[]; // one sentence per suggested combo, in the order of suggestCombos()
}

const formWord = (f: Form) => (f.pts >= 11 ? "great" : f.pts >= 7 ? "decent" : "poor");

export function templateAnalysis(P: Prediction, locale: Locale, compName: string | null): Analysis {
  const H = P.home.name;
  const A = P.away.name;
  const fav = P.pH > P.pA + 0.08 ? "h" : P.pA > P.pH + 0.08 ? "a" : "bal";
  const o25 = P.over["2.5"];
  const goals = o25 > 0.55 ? "open" : o25 < 0.42 ? "tight" : "mid";
  const fh = formWord(P.form.h);
  const fa = formWord(P.form.a);
  const lh = P.lh.toFixed(1);
  const la = P.la.toFixed(1);
  const top = P.scores[0];
  void hashStr;
  const L = {
    fr: {
      fw: { great: "arrive en pleine confiance", decent: "traverse une période correcte", poor: "cherche encore son rythme" },
      sum: () =>
        `${H} ${P.neutral ? "affronte" : "reçoit"} ${A}${compName ? ` en ${compName}` : ""}. ${H} ${L.fr.fw[fh]}, tandis que ${A} ${L.fr.fw[fa]}. ${
          fav === "h"
            ? `Le modèle place ${H} en favori, porté par ${P.cmp.att > 0.55 ? "une attaque plus productive" : "une meilleure solidité"}.`
            : fav === "a"
              ? `Le modèle donne l'avantage à ${A}, malgré le déplacement.`
              : "Les deux équipes se tiennent de près : le moindre détail peut faire basculer le match."
        }`,
      s1: () => [
        fav === "h"
          ? `${H} devrait prendre l'initiative et installer son jeu dans la moitié adverse. Avec ${lh} but attendu en moyenne, la pression offensive sera constante.`
          : fav === "a"
            ? `${A} a les arguments pour imposer son rythme, même loin de ses bases : ${la} but attendu de son côté contre ${lh} pour ${H}.`
            : `Le début de match devrait être prudent, chaque équipe cherchant d'abord à ne pas se découvrir. Les buts attendus sont proches (${lh} contre ${la}).`,
        goals === "open"
          ? `Les deux défenses concèdent régulièrement, ce qui ouvre la porte à un match animé avec des buts des deux côtés (${pct(P.btts)} % de chances que les deux équipes marquent).`
          : goals === "tight"
            ? "Les défenses tiennent bien cette saison : un match fermé, avec peu d'occasions franches, reste le plus probable."
            : "Le volume de buts devrait rester dans la moyenne, autour de deux ou trois réalisations.",
        `Score le plus probable selon le modèle : ${top.s.replace("-", " - ")} (${pct(top.p)} %).`,
      ],
      T: { hw: `Victoire de ${H}`, aw: `Victoire de ${A}`, dr: "Partage des points", ov: "Match à buts", un: "Match verrouillé", by: "Les deux équipes marquent", bn: "Au moins une équipe muette", dHW: `${pct(P.pH)} % de chances : l'avantage du terrain et la dynamique actuelle comptent.`, dAW: `${pct(P.pA)} % de chances : un succès à l'extérieur reste très possible.`, dDR: `${pct(P.pD)} % de chances : deux blocs proches qui s'annulent.`, dOV: `${pct(o25)} % de chances de voir au moins 3 buts.`, dUN: `${pct(1 - o25)} % de chances de rester sous 2,5 buts.`, dBY: `${pct(P.btts)} % : les deux attaques trouvent la faille.`, dBN: `${pct(1 - P.btts)} % : une défense garde sa cage inviolée.` },
    },
    en: {
      fw: { great: "comes in full of confidence", decent: "is in a steady spell", poor: "is still looking for rhythm" },
      sum: () =>
        `${H} ${P.neutral ? "face" : "host"} ${A}${compName ? ` (${compName})` : ""}. ${H} ${L.en.fw[fh]}, while ${A} ${L.en.fw[fa]}. ${
          fav === "h"
            ? `The model makes ${H} favourites, driven by ${P.cmp.att > 0.55 ? "a more productive attack" : "a sturdier defence"}.`
            : fav === "a"
              ? `The model leans towards ${A}, despite playing away.`
              : "The sides are closely matched: small details may decide it."
        }`,
      s1: () => [
        fav === "h"
          ? `${H} should take the initiative and play in the opposition half. With ${lh} expected goals, the pressure will be constant.`
          : fav === "a"
            ? `${A} have the tools to dictate the tempo even away from home: ${la} expected goals against ${lh} for ${H}.`
            : `Expect a cautious start, with both teams careful not to open up. Expected goals are close (${lh} vs ${la}).`,
        goals === "open"
          ? `Both defences concede regularly, which points to a lively game with goals at both ends (${pct(P.btts)}% chance both teams score).`
          : goals === "tight"
            ? "Both defences have held up well this season: a tight game with few clear chances is the likeliest outcome."
            : "The goal count should stay around average, two or three in total.",
        `Most likely score according to the model: ${top.s.replace("-", " - ")} (${pct(top.p)}%).`,
      ],
      T: { hw: `${H} win`, aw: `${A} win`, dr: "Points shared", ov: "Goal-fest", un: "Locked game", by: "Both teams score", bn: "At least one blank", dHW: `${pct(P.pH)}% chance: home advantage and current momentum matter.`, dAW: `${pct(P.pA)}% chance: an away win is well within reach.`, dDR: `${pct(P.pD)}% chance: two evenly matched sides cancel out.`, dOV: `${pct(o25)}% chance of 3+ goals.`, dUN: `${pct(1 - o25)}% chance of under 2.5 goals.`, dBY: `${pct(P.btts)}%: both attacks find a way through.`, dBN: `${pct(1 - P.btts)}%: one defence keeps a clean sheet.` },
    },
    es: {
      fw: { great: "llega lleno de confianza", decent: "atraviesa un momento correcto", poor: "aún busca su ritmo" },
      sum: () =>
        `${H} ${P.neutral ? "se mide a" : "recibe a"} ${A}${compName ? ` en ${compName}` : ""}. ${H} ${L.es.fw[fh]}, mientras que ${A} ${L.es.fw[fa]}. ${
          fav === "h"
            ? `El modelo sitúa a ${H} como favorito, gracias a ${P.cmp.att > 0.55 ? "un ataque más productivo" : "una defensa más sólida"}.`
            : fav === "a"
              ? `El modelo da ventaja a ${A}, pese a jugar fuera.`
              : "Los dos equipos están muy igualados: cualquier detalle puede decidir."
        }`,
      s1: () => [
        fav === "h"
          ? `${H} debería tomar la iniciativa y jugar en campo rival. Con ${lh} goles esperados, la presión será constante.`
          : fav === "a"
            ? `${A} tiene argumentos para imponer su ritmo incluso fuera: ${la} goles esperados frente a ${lh} de ${H}.`
            : `Se espera un inicio prudente. Los goles esperados están muy cerca (${lh} contra ${la}).`,
        goals === "open"
          ? `Ambas defensas encajan con frecuencia: partido abierto con goles en las dos áreas (${pct(P.btts)} % de que ambos marquen).`
          : goals === "tight"
            ? "Las defensas han rendido bien esta temporada: lo más probable es un partido cerrado."
            : "El número de goles debería rondar la media, dos o tres en total.",
        `Marcador más probable según el modelo: ${top.s.replace("-", " - ")} (${pct(top.p)} %).`,
      ],
      T: { hw: `Victoria de ${H}`, aw: `Victoria de ${A}`, dr: "Reparto de puntos", ov: "Partido con goles", un: "Partido cerrado", by: "Ambos marcan", bn: "Al menos uno no marca", dHW: `${pct(P.pH)} %: el factor campo y la dinámica actual pesan.`, dAW: `${pct(P.pA)} %: una victoria visitante es muy posible.`, dDR: `${pct(P.pD)} %: dos bloques parejos que se anulan.`, dOV: `${pct(o25)} % de ver 3 goles o más.`, dUN: `${pct(1 - o25)} % de quedar por debajo de 2,5.`, dBY: `${pct(P.btts)} %: los dos ataques encuentran hueco.`, dBN: `${pct(1 - P.btts)} %: una defensa deja la portería a cero.` },
    },
  };
  const D = L[locale];
  const T = D.T;
  const order = (
    [
      ["hw", "dHW", P.pH],
      ["dr", "dDR", P.pD],
      ["aw", "dAW", P.pA],
    ] as const
  )
    .slice()
    .sort((x, y) => y[2] - x[2]);
  return {
    summary: D.sum(),
    scenario: [D.s1().join(" ")],
    alternatives: [
      { title: T[order[1][0]], detail: T[order[1][1]] },
      o25 >= 0.5 ? { title: T.ov, detail: `${T.dOV} ${P.btts >= 0.5 ? T.dBY : T.dBN}` } : { title: T.un, detail: `${T.dUN} ${P.btts >= 0.5 ? T.dBY : T.dBN}` },
    ],
    source: "template",
  };
}
