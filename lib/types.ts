// Provider-neutral data model shared by the API routes, the engine and the UI.
import type { TeamSeason } from "./props.ts";
import type { MatchQuotes } from "./value.ts";
export type CompType = "league" | "cup";

export interface Team {
  id: string;
  name: string;
  shortName?: string;
  country: string;
  compId: string | null; // domestic league, when known
  crestUrl?: string | null; // real provider only; demo uses generated crests
  rating?: number; // demo provider only: 50-95 strength prior
  altName?: string; // full official name, used to match teams across data sources
}

export interface Competition {
  id: string;
  name: string;
  nameEn?: string;
  country: string;
  flag: string;
  short: string;
  type: CompType;
  zones?: { ucl: number; uel: number; rel: number };
  knockout?: boolean; // pure knockout cup: no table or season projection
  emblemUrl?: string | null;
}

export interface Fixture {
  id: string;
  compId: string;
  round: number | null;
  stage?: string | null;
  date: string; // ISO
  homeId: string;
  awayId: string;
  hs: number | null;
  as: number | null;
}

export interface StandingRow {
  teamId: string;
  p: number;
  w: number;
  d: number;
  l: number;
  gf: number;
  ga: number;
  pts: number;
  form: ("W" | "D" | "L")[];
}

export interface PlayerStat {
  name: string;
  teamId: string;
  goals: number;
  assists: number;
  age?: number | null;
}

export interface DataProvider {
  readonly id: "demo" | "football-data" | "football-data+api-football";
  listCompetitions(): Promise<Competition[]>;
  /** Competitions scanned by site-wide features (weekly picks, track record); defaults to all. */
  listFeaturedCompetitions?(): Promise<Competition[]>;
  getCompetition(id: string): Promise<Competition | null>;
  getTeams(compId: string): Promise<Team[]>;
  getFixtures(compId: string): Promise<Fixture[]>;
  getTeam(id: string): Promise<Team | null>;
  searchTeams(q: string): Promise<Team[]>;
  getTeamFixtures(teamId: string): Promise<Fixture[]>;
  getScorers(compId: string): Promise<PlayerStat[] | null>;
  /** Season player stats and corners for prop markets; only on a source that has them. */
  getTeamSeason?(teamId: string): Promise<TeamSeason | null>;
  /** Bookmaker 1X2 odds of a competition's matches on a Paris day, by fixture id; only on a source that has them. */
  getDayOdds?(compId: string, day: string): Promise<Record<string, [number, number, number]>>;
  /** Every bookmaker price (1X2, goals, both teams score, scorers) of a competition's matches on a Paris day, by fixture id. */
  getDayMarkets?(compId: string, day: string): Promise<Record<string, MatchQuotes>>;
  /** Final scores and goalscorers of finished matches, by API-Football fixture number. */
  getResults?(afIds: number[]): Promise<{ id: number; void: boolean; hs: number | null; as: number | null; scorers: string[] }[]>;
}
