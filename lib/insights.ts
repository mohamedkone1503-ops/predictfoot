import type { Prediction } from "./engine";
import type { Locale } from "./locale";
import type { Team } from "./types";

export function strengthsOf(P: Prediction, side: "h" | "a", locale: Locale): ["+" | "-" | "=", string][] {
  const r = P.rates[side];
  const f = P.form[side];
  const W = {
    fr: { att: "Attaque productive ({x} buts/match)", def: "Défense solide ({x} encaissé/match)", form: "Bonne dynamique ({x} pts sur 15)", cs: "{x} matchs sans encaisser", weakD: "Défense perméable ({x} encaissé/match)", weakF: "Forme irrégulière ({x} pts sur 15)" },
    en: { att: "Productive attack ({x} goals/game)", def: "Solid defence ({x} conceded/game)", form: "Good momentum ({x} pts out of 15)", cs: "{x} clean sheets", weakD: "Leaky defence ({x} conceded/game)", weakF: "Patchy form ({x} pts out of 15)" },
    es: { att: "Ataque productivo ({x} goles/partido)", def: "Defensa sólida ({x} encajados/partido)", form: "Buena dinámica ({x} pts de 15)", cs: "{x} porterías a cero", weakD: "Defensa frágil ({x} encajados/partido)", weakF: "Forma irregular ({x} pts de 15)" },
  }[locale];
  const fx = (k: keyof typeof W, x: string | number) => W[k].replace("{x}", String(x));
  const out: ["+" | "-" | "=", string][] = [];
  if (r.gf >= 1.6) out.push(["+", fx("att", r.gf.toFixed(1))]);
  if (r.ga <= 1.05 && r.n) out.push(["+", fx("def", r.ga.toFixed(1))]);
  if (f.pts >= 10) out.push(["+", fx("form", f.pts)]);
  if (r.cs >= 3) out.push(["+", fx("cs", r.cs)]);
  if (r.ga >= 1.6) out.push(["-", fx("weakD", r.ga.toFixed(1))]);
  if (f.pts <= 5 && f.rs.length) out.push(["-", fx("weakF", f.pts)]);
  if (!out.length) out.push(["=", fx("form", f.pts)]);
  return out.slice(0, 3);
}

export function factorsOf(P: Prediction, locale: Locale): [Team, string][] {
  const H = P.home;
  const A = P.away;
  const F = {
    fr: { att: "Supériorité offensive", def: "Avantage défensif", form: "{w}V sur 5 matchs", h2h: "Domine les face-à-face ({w}V / {n})", home: "Avantage du terrain" },
    en: { att: "Attacking edge", def: "Defensive edge", form: "{w}W in last 5", h2h: "Leads head-to-head ({w}W / {n})", home: "Home advantage" },
    es: { att: "Superioridad ofensiva", def: "Ventaja defensiva", form: "{w}V en 5 partidos", h2h: "Domina el cara a cara ({w}V / {n})", home: "Ventaja de campo" },
  }[locale];
  const side = (x: number) => (x >= 0.5 ? H : A);
  const o: [Team, string][] = [
    [side(P.cmp.att), F.att],
    [side(P.cmp.def), F.def],
    [H, F.form.replace("{w}", String(P.form.h.w))],
    [A, F.form.replace("{w}", String(P.form.a.w))],
  ];
  if (P.hw !== P.aw) o.push([P.hw > P.aw ? H : A, F.h2h.replace("{w}", String(Math.max(P.hw, P.aw))).replace("{n}", String(P.h2h.length))]);
  if (!P.neutral) o.push([H, F.home]);
  return o;
}
