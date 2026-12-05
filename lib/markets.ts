// Betting markets derived from the model's expected goals (independent Poisson goals).
// Pure and dependency-free so the result page can compute them from any saved prediction.
//
// Half-time markets split each team's expected goals between the halves with the
// share observed across top European leagues: about 45% of goals come before the break.

export const FIRST_HALF_SHARE = 0.45;
const MAX = 11;

function pmfs(l: number): number[] {
  const out: number[] = [];
  let p = Math.exp(-l);
  for (let k = 0; k < MAX; k++) {
    out.push(p);
    p = (p * l) / (k + 1);
  }
  return out;
}

/** P(home = i, away = j), normalised over the 0..10 grid. */
function grid(lh: number, la: number): number[][] {
  const h = pmfs(lh);
  const a = pmfs(la);
  const g = h.map((ph) => a.map((pa) => ph * pa));
  const tot = g.flat().reduce((s, x) => s + x, 0);
  return g.map((r) => r.map((x) => x / tot));
}

type R3 = { home: number; draw: number; away: number };

function result(g: number[][]): R3 {
  const r = { home: 0, draw: 0, away: 0 };
  g.forEach((row, i) => row.forEach((p, j) => (i > j ? (r.home += p) : i === j ? (r.draw += p) : (r.away += p))));
  return r;
}

export interface Markets {
  doubleChance: { "1X": number; "12": number; X2: number };
  /** Draw no bet: the stake comes back on a draw. */
  drawNoBet: { home: number; away: number };
  /** Total goals: 0, 1, 2, 3, 4, 5+. */
  exactGoals: number[];
  cleanSheet: { home: number; away: number };
  teamGoals: { home: { o05: number; o15: number }; away: { o05: number; o15: number } };
  /** European handicap, three-way, from the home side: -1 means home must win by 2. */
  euroHandicap: { line: number; home: number; draw: number; away: number }[];
  /** Asian handicap from the home side: win, push (stake back) and lose. */
  asianHandicap: { line: number; win: number; push: number; lose: number }[];
  halfTime: R3;
  halfTimeScores: { s: string; p: number }[];
  /** Half-time / full-time, e.g. "1/1", "X/2". */
  htft: { k: string; p: number }[];
  halves: { firstOver05: number; secondOver05: number; firstOver15: number; secondOver15: number; most: { first: number; second: number; equal: number } };
}

export function markets(lh: number, la: number): Markets {
  const g = grid(lh, la);
  const full = result(g);

  const exactGoals = [0, 0, 0, 0, 0, 0];
  let homeCS = 0;
  let awayCS = 0;
  const tg = { home: { o05: 0, o15: 0 }, away: { o05: 0, o15: 0 } };
  const byDiff = new Map<number, number>();
  g.forEach((row, i) =>
    row.forEach((p, j) => {
      exactGoals[Math.min(i + j, 5)] += p;
      if (j === 0) homeCS += p;
      if (i === 0) awayCS += p;
      if (i > 0) tg.home.o05 += p;
      if (i > 1) tg.home.o15 += p;
      if (j > 0) tg.away.o05 += p;
      if (j > 1) tg.away.o15 += p;
      byDiff.set(i - j, (byDiff.get(i - j) ?? 0) + p);
    }),
  );
  const diff = (pred: (d: number) => boolean) => [...byDiff].filter(([d]) => pred(d)).reduce((s, [, p]) => s + p, 0);

  const euroHandicap = [-2, -1, 1, 2].map((line) => ({
    line,
    home: diff((d) => d + line > 0),
    draw: diff((d) => d + line === 0),
    away: diff((d) => d + line < 0),
  }));
  const asianHandicap = [-1.5, -1, -0.5, 0, 0.5, 1, 1.5].map((line) => ({
    line,
    win: diff((d) => d + line > 0),
    push: diff((d) => d + line === 0),
    lose: diff((d) => d + line < 0),
  }));

  // Halves as independent Poisson processes.
  const g1 = grid(lh * FIRST_HALF_SHARE, la * FIRST_HALF_SHARE);
  const g2 = grid(lh * (1 - FIRST_HALF_SHARE), la * (1 - FIRST_HALF_SHARE));
  const halfTime = result(g1);
  const halfTimeScores = g1
    .flatMap((row, i) => row.map((p, j) => ({ s: `${i}-${j}`, p })))
    .sort((x, y) => y.p - x.p)
    .slice(0, 4);

  const sign = (d: number) => (d > 0 ? "1" : d === 0 ? "X" : "2");
  const htftMap = new Map<string, number>();
  const tot1 = new Map<number, number>();
  const tot2 = new Map<number, number>();
  const d2 = new Map<number, number>();
  g2.forEach((row, i) =>
    row.forEach((p, j) => {
      d2.set(i - j, (d2.get(i - j) ?? 0) + p);
      tot2.set(i + j, (tot2.get(i + j) ?? 0) + p);
    }),
  );
  g1.forEach((row, i) =>
    row.forEach((p, j) => {
      tot1.set(i + j, (tot1.get(i + j) ?? 0) + p);
      for (const [dd, q] of d2) {
        const k = `${sign(i - j)}/${sign(i - j + dd)}`;
        htftMap.set(k, (htftMap.get(k) ?? 0) + p * q);
      }
    }),
  );
  const over = (m: Map<number, number>, n: number) => [...m].filter(([k]) => k > n).reduce((s, [, p]) => s + p, 0);
  const most = { first: 0, second: 0, equal: 0 };
  for (const [a, pa] of tot1)
    for (const [b, pb] of tot2) {
      if (a > b) most.first += pa * pb;
      else if (a < b) most.second += pa * pb;
      else most.equal += pa * pb;
    }

  return {
    doubleChance: { "1X": full.home + full.draw, "12": full.home + full.away, X2: full.draw + full.away },
    drawNoBet: { home: full.home / (full.home + full.away), away: full.away / (full.home + full.away) },
    exactGoals,
    cleanSheet: { home: homeCS, away: awayCS },
    teamGoals: tg,
    euroHandicap,
    asianHandicap,
    halfTime,
    halfTimeScores,
    htft: [...htftMap].map(([k, p]) => ({ k, p })).sort((x, y) => y.p - x.p),
    halves: {
      firstOver05: over(tot1, 0.5),
      secondOver05: over(tot2, 0.5),
      firstOver15: over(tot1, 1.5),
      secondOver15: over(tot2, 1.5),
      most,
    },
  };
}

/**
 * How many probabilities the full analysis of a match shows on screen (1N2, goals, exact scores and every
 * market above). A real count of what is computed, used on the subscription window.
 */
export function probabilityCount(topScores: number, lh = 1.4, la = 1.1): number {
  const m = markets(lh, la);
  const main = 3 + 1 + 3 + 1 + topScores; // 1N2, both score, over 1.5/2.5/3.5, under 2.5, exact scores
  return (
    main +
    3 + 2 + m.exactGoals.length + 2 + 4 +
    m.euroHandicap.length * 3 + m.asianHandicap.length +
    3 + m.halfTimeScores.length + Math.min(5, m.htft.length) + 4 + 3
  );
}
