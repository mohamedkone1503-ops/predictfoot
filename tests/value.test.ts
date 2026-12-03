import { test } from "node:test";
import assert from "node:assert/strict";
import { confOf, findValues, levelOf, matchPlayer, modelChances, outcomeOf, parseBookmakers, quoteOf, recordOf, scorerValues, stakeOf, VALUE, type MatchQuotes } from "../lib/value.ts";

const q = (avg: number) => ({ avg, best: avg, book: "B", n: 5 });

test("the coordinator's example: 50% at 2.40 is +20% value, a strong one", () => {
  const chances = { ...modelChances(1.4, 1.1), "1": 0.5 };
  const quotes: MatchQuotes = { af: 1, markets: { "1": q(2.4), N: q(3.4), "2": q(3.3) }, scorers: {} };
  const [v] = findValues(chances, quotes, 1);
  assert.equal(v.market, "1");
  assert.ok(Math.abs(v.value - 0.2) < 1e-9);
  assert.equal(v.fair, 2);
  assert.equal(v.level, "strong");
  assert.ok(v.stake > 0 && v.stake <= VALUE.cap);
});

test("no value when the price is fair or worse, and no absurd gap is kept", () => {
  const chances = { ...modelChances(1.4, 1.1), "1": 0.5 };
  assert.deepEqual(findValues(chances, { af: 1, markets: { "1": q(1.95), N: q(3.4), "2": q(3) }, scorers: {} }, 1), []);
  // +75%: the model is more likely wrong than every bookmaker
  assert.deepEqual(findValues({ ...chances, "1": 0.7 }, { af: 1, markets: { "1": q(2.5), N: q(3.4), "2": q(3) }, scorers: {} }, 1), []);
});

test("one bet per family: over 1.5 and over 2.5 are not both shown", () => {
  const ch = modelChances(2.2, 1.6);
  const quotes: MatchQuotes = { af: 1, markets: { o15: q(1.5), u15: q(2.6), o25: q(2.3), u25: q(1.6) }, scorers: {} };
  const out = findValues(ch, quotes, 1);
  assert.equal(out.filter((v) => v.market.startsWith("o") || v.market.startsWith("u")).length, 1);
});

test("levels and prudent stakes", () => {
  assert.equal(levelOf(0.06), "light");
  assert.equal(levelOf(0.1), "good");
  assert.equal(levelOf(0.15), "strong");
  // Never above the cap, smaller with less confidence, 0 when the blended edge is gone.
  assert.ok(stakeOf(0.6, 0.4, 2.6, 1) <= VALUE.cap);
  assert.ok(stakeOf(0.55, 0.45, 2.2, 0.5) <= stakeOf(0.55, 0.45, 2.2, 1));
  assert.equal(stakeOf(0.5, 0.4, 2.0, 1), 0);
  assert.equal(confOf(12, 15), 1);
  assert.equal(confOf(7, 20), 0.75);
  assert.equal(confOf(4, 20), 0.5);
});

test("bookmakers are read by market, the average is the median", () => {
  const m = parseBookmakers(9, [
    { name: "1xBet", bets: [{ id: 1, name: "Match Winner", values: [{ value: "Home", odd: "2.10" }, { value: "Draw", odd: "3.40" }, { value: "Away", odd: "3.50" }] }, { id: 5, name: "Goals Over/Under", values: [{ value: "Over 2.5", odd: "1.90" }, { value: "Under 2.5", odd: "1.95" }] }] },
    { name: "Betclic", bets: [{ id: 1, name: "Match Winner", values: [{ value: "Home", odd: "2.00" }, { value: "Draw", odd: "3.30" }, { value: "Away", odd: "3.60" }] }, { id: 8, name: "Both Teams Score", values: [{ value: "Yes", odd: "1.80" }, { value: "No", odd: "2.00" }] }] },
    { name: "Premier Bet", bets: [{ id: 1, name: "Match Winner", values: [{ value: "Home", odd: "2.30" }, { value: "Draw", odd: "3.20" }, { value: "Away", odd: "3.40" }] }, { id: 92, name: "Anytime Goal Scorer", values: [{ value: "Kylian Mbappe", odd: "2.20" }] }] },
  ]);
  assert.equal(m.af, 9);
  assert.deepEqual(m.markets["1"], { avg: 2.1, best: 2.3, book: "Premier Bet", n: 3 });
  assert.equal(m.markets.o25!.avg, 1.9);
  assert.equal(m.markets.btts_y!.n, 1);
  assert.equal(m.scorers["Kylian Mbappe"].avg, 2.2);
  assert.equal(quoteOf([]), null);
});

test("bookmaker player names find our player only when it is unambiguous", () => {
  const players = [{ name: "K. Mbappé" }, { name: "O. Dembélé" }, { name: "L. Hernández" }, { name: "T. Hernández" }];
  assert.equal(matchPlayer("Kylian Mbappe", players)?.name, "K. Mbappé");
  assert.equal(matchPlayer("Lucas Hernandez", players)?.name, "L. Hernández");
  assert.equal(matchPlayer("Hernandez", players), null);
  assert.equal(matchPlayer("Someone Else", players), null);
});

test("scorer value bets need a bigger edge and a smaller stake", () => {
  const quotes: MatchQuotes = { af: 1, markets: {}, scorers: { "Kylian Mbappe": q(2.6), "Ousmane Dembele": q(3.0) } };
  const out = scorerValues([{ name: "K. Mbappé", anytime: 0.45 }, { name: "O. Dembélé", anytime: 0.35 }], quotes, 1);
  assert.equal(out.length, 1);
  assert.equal(out[0].market, "sc:K. Mbappé");
  assert.ok(out[0].stake <= VALUE.capScorer);
});

test("bets are settled from the score and the goalscorers", () => {
  assert.equal(outcomeOf("1", 2, 1, []), "won");
  assert.equal(outcomeOf("N", 1, 1, []), "won");
  assert.equal(outcomeOf("2", 2, 1, []), "lost");
  assert.equal(outcomeOf("o25", 2, 1, []), "won");
  assert.equal(outcomeOf("u25", 2, 1, []), "lost");
  assert.equal(outcomeOf("btts_y", 2, 0, []), "lost");
  assert.equal(outcomeOf("btts_n", 2, 0, []), "won");
  assert.equal(outcomeOf("sc:K. Mbappé", 2, 0, ["K. Mbappé", "O. Dembélé"]), "won");
  assert.equal(outcomeOf("sc:K. Mbappé", 2, 0, ["O. Dembélé"]), "lost");
  assert.equal(outcomeOf("sc:K. Mbappé", 2, 0, null), null);
});

test("the record counts every settled bet, losses included", () => {
  const r = recordOf([
    { odds: 2.4, stake: 0.02, level: "strong", result: "won" },
    { odds: 2.0, stake: 0.01, level: "good", result: "lost" },
    { odds: 3.0, stake: 0.01, level: "good", result: "lost" },
    { odds: 1.8, stake: 0.01, level: "light", result: "void" },
    { odds: 1.9, stake: 0.01, level: "light", result: null },
  ]);
  assert.equal(r.bets, 3);
  assert.equal(r.won, 1);
  assert.equal(r.pending, 1);
  assert.ok(Math.abs(r.units - (1.4 - 2)) < 1e-9);
  assert.ok(Math.abs(r.bank - (0.02 * 1.4 - 0.02)) < 1e-9);
  assert.equal(r.levels.good.bets, 2);
});
