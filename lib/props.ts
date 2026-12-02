// Player and team "prop" markets: scorers, assists, shots on target, cards, corners.
// Pure functions over season statistics, so they can be tested without any API.
//
// Each player's expected count in this match is their share of the team's season
// output, scaled by the goals our model expects from the team (for goals and
// assists) or by their own per-appearance rate (shots, cards), assuming they play
// as usual. Counts are then treated as Poisson.

export interface PlayerSeason {
  name: string;
  photo?: string | null;
  position?: string | null;
  apps: number; // appearances
  minutes: number;
  goals: number;
  assists: number;
  shotsOn: number;
  yellow: number;
  red: number;
}

export interface TeamSeason {
  matches: number; // matches covered by the player stats
  players: PlayerSeason[];
  /** Corners won and conceded per match over recent matches, when known. */
  corners?: { for: number; against: number } | null;
}

export interface PlayerProp {
  name: string;
  photo?: string | null;
  side: "home" | "away";
  anytime: number; // scores at least once
  first: number; // scores the first goal of the match
  assist: number; // at least one assist
  shotOn: number; // at least one shot on target
  booked: number; // at least one card
}

export interface MatchProps {
  scorers: PlayerProp[];
  assisters: PlayerProp[];
  shooters: PlayerProp[];
  booked: PlayerProp[];
  shotsOn: { home: number; away: number; over: { line: number; p: number }[] };
  cards: { expected: number; over: { line: number; p: number }[] } | null;
  corners: { home: number; away: number; expected: number; over: { line: number; p: number }[] } | null;
}

const atLeastOne = (mu: number) => 1 - Math.exp(-Math.max(0, mu));

/** P(X > line) for X ~ Poisson(mu). */
export function poissonOver(mu: number, line: number): number {
  let p = Math.exp(-mu);
  let cdf = 0;
  for (let k = 0; k <= Math.floor(line); k++) {
    cdf += p;
    p = (p * mu) / (k + 1);
  }
  return Math.max(0, 1 - cdf);
}

/** Season stats of regulars only: enough minutes to say something. */
const regulars = (t: TeamSeason) => t.players.filter((p) => p.minutes >= 270 && p.apps >= 3);

function teamProps(t: TeamSeason, lambda: number, total: number, side: "home" | "away"): PlayerProp[] {
  const m = Math.max(1, t.matches);
  const goalsPerMatch = Math.max(0.3, t.players.reduce((s, p) => s + p.goals, 0) / m);
  const assistsPerMatch = Math.max(0.2, t.players.reduce((s, p) => s + p.assists, 0) / m);
  return regulars(t).map((p) => {
    // Assuming the player plays today as usual: their output per appearance, relative
    // to the team's output per match, applied to the goals our model expects today.
    const muG = (p.goals / p.apps / goalsPerMatch) * lambda;
    const muA = (p.assists / p.apps / assistsPerMatch) * lambda * (assistsPerMatch / goalsPerMatch);
    const perApp = (x: number) => x / p.apps;
    return {
      name: p.name,
      photo: p.photo ?? null,
      side,
      anytime: atLeastOne(muG),
      first: total > 0 ? (muG / total) * atLeastOne(total) : 0,
      assist: atLeastOne(muA),
      shotOn: atLeastOne(perApp(p.shotsOn)),
      booked: atLeastOne(perApp(p.yellow + p.red)),
    };
  });
}

export function matchProps(home: TeamSeason, away: TeamSeason, lh: number, la: number): MatchProps {
  const total = lh + la;
  const players = [...teamProps(home, lh, total, "home"), ...teamProps(away, la, total, "away")];
  const top = (k: keyof Pick<PlayerProp, "anytime" | "assist" | "shotOn" | "booked">, n = 8) =>
    [...players].sort((a, b) => b[k] - a[k]).slice(0, n).filter((p) => p[k] > 0.01);

  // Team shots on target: season rate per match, scaled by how many goals we expect
  // today compared with the team's usual scoring.
  const teamRate = (t: TeamSeason, key: "shotsOn" | "goals") => t.players.reduce((s, p) => s + p[key], 0) / Math.max(1, t.matches);
  const sot = (t: TeamSeason, lambda: number) => {
    const base = teamRate(t, "shotsOn");
    const usual = Math.max(0.3, teamRate(t, "goals"));
    return base * Math.min(1.6, Math.max(0.6, lambda / usual));
  };
  const sh = sot(home, lh);
  const sa = sot(away, la);

  const cardRate = (t: TeamSeason) => t.players.reduce((s, p) => s + p.yellow + p.red, 0) / Math.max(1, t.matches);
  const expCards = cardRate(home) + cardRate(away);
  const cards = home.matches && away.matches ? { expected: expCards, over: [2.5, 3.5, 4.5, 5.5].map((line) => ({ line, p: poissonOver(expCards, line) })) } : null;

  let corners: MatchProps["corners"] = null;
  if (home.corners && away.corners) {
    // Home corners: what home usually wins and away usually concedes, averaged.
    const ch = (home.corners.for + away.corners.against) / 2;
    const ca = (away.corners.for + home.corners.against) / 2;
    corners = { home: ch, away: ca, expected: ch + ca, over: [7.5, 8.5, 9.5, 10.5, 11.5].map((line) => ({ line, p: poissonOver(ch + ca, line) })) };
  }

  return {
    scorers: top("anytime"),
    assisters: top("assist", 6),
    shooters: top("shotOn", 6),
    booked: top("booked", 6),
    shotsOn: { home: sh, away: sa, over: [6.5, 7.5, 8.5, 9.5].map((line) => ({ line, p: poissonOver(sh + sa, line) })) },
    cards,
    corners,
  };
}
