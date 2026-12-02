// Knockout bracket of a cup, from the first knockout round to the final.
//
// Rounds already drawn come from the real fixtures (two legs or one, with scores).
// Rounds not drawn yet are projected: the winners of neighbouring ties meet, as in a
// fixed bracket. For a cup with a league phase and no knockout match yet (Champions
// League format), the whole bracket is projected from the league-phase order:
// 9th to 24th play the knockout play-offs, 1st to 8th wait in the round of 16.
//
// A Monte-Carlo run plays every undecided tie with the model's goal rates, so each
// slot gets its most likely teams and each team its chance of reaching every round.
import { rng, samplePoisson, type Base, type Strength } from "./engine.ts";
import type { Fixture } from "./types";

export type RoundKey = "po" | "r128" | "r64" | "r32" | "r16" | "qf" | "sf" | "f" | `k${number}`;

export interface Leg {
  homeId: string;
  awayId: string;
  date: string;
  hs: number | null;
  as: number | null;
}

type Side = { team: string } | { from: string };

interface Node {
  id: string;
  round: number; // index in rounds
  a: Side;
  b: Side;
  legs: Leg[]; // real legs, when drawn
  single: boolean; // one match on neutral ground (projected final)
  winner: string | null; // known winner
}

export interface SlotSide {
  team: string | null; // most likely team in this slot
  p: number; // chance that this team is in the slot
  win: number; // chance that this team wins the slot, head-to-head against the other likeliest club
}

export interface Slot {
  id: string;
  legs: Leg[];
  a: SlotSide;
  b: SlotSide;
  winner: string | null;
  projected: boolean; // not drawn yet
}

export interface BracketRound {
  key: RoundKey;
  slots: Slot[];
}

export interface Bracket {
  rounds: BracketRound[];
  /** Chance of each team reaching each round (same order as rounds) and of winning the cup. */
  teams: { teamId: string; reach: number[]; win: number }[];
  runs: number;
}

/** The knockout round a fixture belongs to; null for league, group and qualifying matches. */
export function stageOf(f: Fixture): { key: RoundKey; order: number } | null {
  if (f.round !== null || !f.stage) return null;
  const s = f.stage.toUpperCase().replace(/[^A-Z0-9]+/g, "_");
  if (/QUALIF|PRELIM|GROUP|LEAGUE|REGULAR|THIRD|3RD_PLACE|RELEGATION|CHAMPIONSHIP_ROUND/.test(s)) return null;
  if (s.includes("KNOCKOUT") && s.includes("PLAY")) return { key: "po", order: 10 };
  // football-data calls the knockout play-offs "PLAYOFFS"; API-Football uses that word for qualifying.
  if (s === "PLAYOFFS" && f.id.startsWith("fm")) return { key: "po", order: 10 };
  if (s === "FINAL" || s === "FINALS") return { key: "f", order: 100 };
  if (s.includes("SEMI")) return { key: "sf", order: 90 };
  if (s.includes("QUARTER")) return { key: "qf", order: 80 };
  if (/LAST_16|ROUND_OF_16|8TH_FINAL/.test(s)) return { key: "r16", order: 70 };
  if (/LAST_32|ROUND_OF_32|16TH_FINAL/.test(s)) return { key: "r32", order: 60 };
  if (/LAST_64|ROUND_OF_64|32ND_FINAL/.test(s)) return { key: "r64", order: 50 };
  if (/LAST_128|ROUND_OF_128/.test(s)) return { key: "r128", order: 40 };
  const m = /^(\d+)(?:ST|ND|RD|TH)_ROUND$/.exec(s) ?? /^ROUND_(\d+)$/.exec(s);
  if (m) return { key: `k${Number(m[1])}`, order: Number(m[1]) };
  return null;
}

const keyFor = (teamsLeft: number, fallback: number): RoundKey =>
  teamsLeft === 2 ? "f" : teamsLeft === 4 ? "sf" : teamsLeft === 8 ? "qf" : teamsLeft === 16 ? "r16" : teamsLeft === 32 ? "r32" : teamsLeft === 64 ? "r64" : teamsLeft === 128 ? "r128" : `k${fallback}`;

/** Standard seeding order so the two best seeds can only meet in the final. */
function seedOrder(n: number): number[] {
  let order = [0];
  while (order.length < n) {
    const size = order.length * 2;
    order = order.flatMap((x) => [x, size - 1 - x]);
  }
  return order;
}

interface BuildInput {
  fixtures: Fixture[];
  /** League-phase order (best first), real or projected; used before any knockout match. */
  order: string[] | null;
  strengthOf: (teamId: string) => Strength;
  base: Base;
  runs?: number;
  seed?: string;
}

export function buildBracket({ fixtures, order, strengthOf, base, runs = 4000, seed = "bracket" }: BuildInput): Bracket | null {
  // ---- real knockout ties, grouped by round then by pair of clubs
  const byStage = new Map<RoundKey, { order: number; ties: Map<string, Leg[]> }>();
  for (const f of fixtures) {
    const st = stageOf(f);
    if (!st) continue;
    const g = byStage.get(st.key) ?? { order: st.order, ties: new Map<string, Leg[]>() };
    const pair = [f.homeId, f.awayId].sort().join("|");
    const legs = g.ties.get(pair) ?? [];
    legs.push({ homeId: f.homeId, awayId: f.awayId, date: f.date, hs: f.hs, as: f.as });
    g.ties.set(pair, legs);
    byStage.set(st.key, g);
  }
  const real = [...byStage.entries()].sort((x, y) => x[1].order - y[1].order);

  const rounds: { key: RoundKey; nodes: Node[] }[] = [];
  const nodeOf = new Map<string, Node>();
  const addRound = (key: RoundKey, nodes: Node[]) => {
    rounds.push({ key, nodes });
    for (const n of nodes) nodeOf.set(n.id, n);
  };

  if (real.length) {
    for (const [key, g] of real) {
      const idx = rounds.length;
      const nodes = [...g.ties.values()].map((legs, i): Node => {
        legs.sort((x, y) => (x.date < y.date ? -1 : 1));
        // The club at home in the last leg is side a (usually the better seed).
        const last = legs[legs.length - 1];
        return { id: `${key}_${i}`, round: idx, a: { team: last.homeId }, b: { team: last.awayId }, legs, single: false, winner: null };
      });
      addRound(key, nodes);
    }
    // Known winners: a club seen in a later round went through; otherwise the aggregate.
    for (let r = 0; r < rounds.length; r++) {
      const later = new Set(rounds.slice(r + 1).flatMap((x) => x.nodes.flatMap((n) => [n.legs[0].homeId, n.legs[0].awayId])));
      for (const n of rounds[r].nodes) {
        const A = (n.a as { team: string }).team;
        const B = (n.b as { team: string }).team;
        if (later.has(A)) n.winner = A;
        else if (later.has(B)) n.winner = B;
        else if (n.legs.every((l) => l.hs !== null)) {
          const ga = n.legs.reduce((s, l) => s + (l.homeId === A ? l.hs! : l.as!), 0);
          const gb = n.legs.reduce((s, l) => s + (l.homeId === B ? l.hs! : l.as!), 0);
          if (ga !== gb) n.winner = ga > gb ? A : B;
        }
      }
    }
    // Champions League format: play-offs drawn, round of 16 not yet. The top 8 wait
    // there, each against the play-off tie of the clubs ranked near 17th - their rank.
    if (rounds[0].key === "po" && !byStage.has("r16") && rounds.length === 1 && order && order.length >= 24) {
      const po = rounds[0].nodes;
      const used = new Set<string>();
      const teamsOf = (n: Node) => [(n.a as { team: string }).team, (n.b as { team: string }).team];
      const nodes = seedOrder(8).map((s): Node => {
        const want = [order[15 - s], order[16 + s]];
        const tie = po.find((n) => !used.has(n.id) && teamsOf(n).some((t) => want.includes(t))) ?? po.find((n) => !used.has(n.id));
        if (tie) used.add(tie.id);
        return { id: `r16_${s}`, round: 1, a: { team: order[s] }, b: tie ? { from: tie.id } : { team: order[s] }, legs: [], single: false, winner: null };
      });
      addRound("r16", nodes);
    }
    // Early rounds of a big cup (dozens of finished ties) say nothing more: start later.
    while (rounds.length > 1 && rounds[0].nodes.length > 8 && rounds[0].nodes.every((n) => n.winner)) rounds.shift();
  } else if (order && order.length >= 16) {
    // ---- league phase not over: project the whole knockout stage from the order
    if (order.length >= 24) {
      const po = Array.from({ length: 8 }, (_, i): Node => ({
        id: `po_${i}`, round: 0, a: { team: order[8 + i] }, b: { team: order[23 - i] }, legs: [], single: false, winner: null,
      }));
      addRound("po", po);
      const r16 = seedOrder(8).map((s): Node => ({
        id: `r16_${s}`, round: 1, a: { team: order[s] }, b: { from: `po_${7 - s}` }, legs: [], single: false, winner: null,
      }));
      addRound("r16", r16);
    } else {
      const so = seedOrder(16);
      const r16 = Array.from({ length: 8 }, (_, i): Node => ({
        id: `r16_${i}`, round: 0, a: { team: order[so[2 * i]] }, b: { team: order[so[2 * i + 1]] }, legs: [], single: false, winner: null,
      }));
      addRound("r16", r16);
    }
  } else {
    return null;
  }

  // ---- rounds not drawn yet: neighbouring winners meet, down to the final
  let prev = rounds[rounds.length - 1].nodes;
  while (prev.length > 1) {
    const idx = rounds.length;
    const key = keyFor(prev.length, idx + 1);
    const nodes: Node[] = [];
    for (let i = 0; i + 1 < prev.length; i += 2) {
      nodes.push({ id: `${key}_${i / 2}`, round: idx, a: { from: prev[i].id }, b: { from: prev[i + 1].id }, legs: [], single: key === "f", winner: null });
    }
    // An odd club out goes straight through (rare in real cups).
    if (prev.length % 2) nodes.push({ id: `${key}_bye`, round: idx, a: { from: prev[prev.length - 1].id }, b: { from: prev[prev.length - 1].id }, legs: [], single: true, winner: null });
    addRound(key, nodes);
    prev = nodes;
  }

  // ---- Monte-Carlo
  const r = rng(seed);
  const memo = new Map<string, Strength>();
  const S = (id: string) => memo.get(id) ?? (memo.set(id, strengthOf(id)), memo.get(id)!);
  const occ = new Map<string, Map<string, number>[]>(); // node -> [side a, side b] counts
  const wins = new Map<string, Map<string, number>>(); // node -> winner counts
  const duel = new Map<string, Map<string, [number, number]>>(); // node -> "A|B" -> [meetings, A wins]
  const reach = new Map<string, number[]>();
  const cup = new Map<string, number>();
  const inc = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1);
  for (const n of rounds.flatMap((x) => x.nodes)) {
    occ.set(n.id, [new Map(), new Map()]);
    wins.set(n.id, new Map());
    duel.set(n.id, new Map());
  }

  const goals = (home: string, away: string, neutral: boolean): [number, number] => {
    const H = S(home);
    const A = S(away);
    const mh = neutral ? (base.mh + base.ma) / 2 : base.mh;
    const ma = neutral ? (base.mh + base.ma) / 2 : base.ma;
    return [samplePoisson(mh * H.att * A.def, r), samplePoisson(ma * A.att * H.def, r)];
  };

  for (let run = 0; run < runs; run++) {
    const won = new Map<string, string>();
    const seen = new Set<string>();
    for (const [ri, round] of rounds.entries()) {
      for (const n of round.nodes) {
        const side = (s: Side) => ("team" in s ? s.team : won.get(s.from)!);
        const A = side(n.a);
        const B = side(n.b);
        const [oa, ob] = occ.get(n.id)!;
        inc(oa, A);
        inc(ob, B);
        for (const t of [A, B]) {
          const key = `${t}@${ri}`;
          if (seen.has(key)) continue;
          seen.add(key);
          const arr = reach.get(t) ?? new Array(rounds.length).fill(0);
          arr[ri]++;
          reach.set(t, arr);
        }
        let w: string;
        if (A === B) w = A;
        else if (n.winner) w = n.winner;
        else {
          let ga = 0;
          let gb = 0;
          const legs: { home: string; away: string; hs: number | null; as: number | null; neutral: boolean }[] = n.legs.length
            ? n.legs.map((l) => ({ home: l.homeId, away: l.awayId, hs: l.hs, as: l.as, neutral: false }))
            : n.single
              ? [{ home: A, away: B, hs: null, as: null, neutral: true }]
              : [{ home: B, away: A, hs: null, as: null, neutral: false }, { home: A, away: B, hs: null, as: null, neutral: false }];
          for (const l of legs) {
            const [h, a] = l.hs !== null && l.as !== null ? [l.hs, l.as] : goals(l.home, l.away, l.neutral);
            if (l.home === A) { ga += h; gb += a; } else { ga += a; gb += h; }
          }
          if (ga !== gb) w = ga > gb ? A : B;
          else {
            // Extra time and penalties: a slight edge to the stronger side.
            const ka = S(A).att / S(B).def;
            const kb = S(B).att / S(A).def;
            w = r() < 0.5 + 0.25 * (ka - kb) / (ka + kb) ? A : B;
          }
        }
        won.set(n.id, w);
        const dk = `${A}|${B}`;
        const dm = duel.get(n.id)!;
        const dv = dm.get(dk) ?? [0, 0];
        dm.set(dk, [dv[0] + 1, dv[1] + (w === A ? 1 : 0)]);
        inc(wins.get(n.id)!, w);
      }
    }
    const final = rounds[rounds.length - 1].nodes[0];
    inc(cup, won.get(final.id)!);
  }

  const top = (m: Map<string, number>): [string | null, number] => {
    let best: string | null = null;
    let c = 0;
    for (const [k, v] of m) if (v > c) { best = k; c = v; }
    return [best, c];
  };
  const out: BracketRound[] = rounds.map((round) => ({
    key: round.key,
    slots: round.nodes
      .filter((n) => !n.id.endsWith("_bye"))
      .map((n): Slot => {
        const [oa, ob] = occ.get(n.id)!;
        const w = wins.get(n.id)!;
        const sideOf = (m: Map<string, number>): SlotSide => {
          const [team, c] = top(m);
          return { team, p: c / runs, win: team && c ? (w.get(team) ?? 0) / c : 0 };
        };
        const a = sideOf(oa);
        const b = sideOf(ob);
        // When the two likeliest clubs meet, show their head-to-head so the pair adds up to 100%.
        const d = duel.get(n.id)!.get(`${a.team}|${b.team}`);
        if (d && d[0] > 0) {
          a.win = d[1] / d[0];
          b.win = 1 - a.win;
        }
        return { id: n.id, legs: n.legs, a, b, winner: n.winner, projected: n.legs.length === 0 };
      }),
  }));
  const teams = [...reach.entries()]
    .map(([teamId, arr]) => ({ teamId, reach: arr.map((c) => c / runs), win: (cup.get(teamId) ?? 0) / runs }))
    .sort((x, y) => y.win - x.win || y.reach[y.reach.length - 1] - x.reach[x.reach.length - 1]);
  return { rounds: out, teams, runs };
}
