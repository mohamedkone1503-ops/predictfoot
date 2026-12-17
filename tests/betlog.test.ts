import { test } from "node:test";
import assert from "node:assert/strict";
import { betStats, budgetLevel, parseCoupon, type Bet } from "../lib/betlog.ts";
import { marginKeep, valueOf } from "../lib/comboCheck.ts";

const b = (o: Partial<Bet>): Bet => ({ id: Math.random().toString(), placed_on: "2026-12-01", label: "x", stake: 10, odds: 2, status: "pending", ...o });

test("betlog: real results count only settled bets", () => {
  const s = betStats([b({ status: "won", odds: 3 }), b({ status: "lost" }), b({ status: "void" }), b({ status: "pending" }), b({ placed_on: "2026-11-20", status: "lost" })], "2026-12");
  assert.equal(s.staked, 40);
  assert.equal(s.returned, 40); // 30 won + 10 back on the void bet
  assert.equal(s.profit, 0);
  assert.equal(s.winRate, 1 / 3);
  assert.equal(s.pending, 1);
  assert.equal(s.monthStaked, 40); // the 4 bets of December, pending included
});

test("betlog: budget levels warn at 80 %", () => {
  assert.equal(budgetLevel(50, null), "none");
  assert.equal(budgetLevel(79, 100), "ok");
  assert.equal(budgetLevel(80, 100), "warn");
  assert.equal(budgetLevel(100, 100), "over");
});

test("betlog: a pasted slip gives total odds, stake and selections", () => {
  const c = parseCoupon("PSG - Marseille  1  @1.65\nReal Madrid - Barcelone  Plus de 2.5  @1.80\nCote totale : 2,97\nMise : 2 000 FCFA");
  assert.equal(c.odds, 2.97);
  assert.equal(c.stake, 2000);
  assert.equal(c.legs.length, 2);
  const d = parseCoupon("Lyon - Monaco 1X 1.40\nLille - Nice 2 2.10");
  assert.equal(d.odds, 2.94);
});

test("combo truth: margins multiply, value compares price and chance", () => {
  assert.ok(Math.abs(marginKeep(1) - 0.95) < 1e-12);
  assert.ok(Math.abs(marginKeep(8) - Math.pow(0.95, 8)) < 1e-12);
  assert.ok(Math.abs(valueOf(0.5, 2.2) - 0.1) < 1e-12);
  assert.ok(valueOf(0.2, 4) < 0);
});

test("bettor summary for the assistant: facts from the user's own bets only", async () => {
  const { bettorSummary } = await import("../lib/betlog.ts");
  assert.equal(bettorSummary([], null, "XOF"), null);
  const s = bettorSummary(
    [
      { id: "1", placed_on: "2026-12-01", label: "Combiné 3 sélections : A", stake: 1000, odds: 3, status: "won" },
      { id: "2", placed_on: "2026-12-02", label: "PSG", stake: 2000, odds: 1.5, status: "lost" },
      { id: "3", placed_on: "2026-12-03", label: "OM ou nul", stake: 3000, odds: 1.4, status: "pending" },
    ],
    20000,
    "XOF",
    "2026-12",
  )!;
  assert.match(s, /3 bets noted \(1 combos\)/);
  assert.match(s, /win rate 50% over 2 settled/);
  assert.match(s, /usual stake 2000 FCFA, usual odds 1\.50/);
  assert.match(s, /monthly budget 20000 FCFA, 6000 already staked/);
  assert.match(s, /open bets: OM ou nul/);
});
