// Demo provider: deterministic, fictional-but-plausible season data so the app
// works with no API key. Results before "now" are drawn from the same Poisson model.
import { hashStr, prior, rng, samplePoisson } from "../engine";
import type { Competition, DataProvider, Fixture, PlayerStat, Team } from "../types";

const RAW: Record<string, { name: string; country: string; flag: string; short: string; ucl: number; uel: number; rel: number; teams: string }> = {
  l1: { name: "Ligue 1", country: "France", flag: "🇫🇷", short: "L1", ucl: 4, uel: 2, rel: 3, teams: "Paris Saint-Germain:92|Marseille:78|Monaco:77|Lille:75|Lyon:74|Nice:70|Lens:72|Rennes:68|Strasbourg:67|Brest:62|Toulouse:63|Nantes:58|Auxerre:55|Angers:52|Le Havre:52|Lorient:54|Metz:50|Paris FC:56" },
  pl: { name: "Premier League", country: "England", flag: "🏴", short: "PL", ucl: 4, uel: 3, rel: 3, teams: "Liverpool:90|Arsenal:90|Manchester City:89|Chelsea:84|Newcastle:80|Tottenham:79|Aston Villa:79|Manchester United:77|Brighton:74|Nottingham Forest:73|Bournemouth:71|Crystal Palace:72|Brentford:70|Fulham:69|Everton:66|West Ham:66|Wolves:62|Leeds:61|Burnley:57|Sunderland:60" },
  ll: { name: "La Liga", country: "Spain", flag: "🇪🇸", short: "LL", ucl: 4, uel: 2, rel: 3, teams: "Real Madrid:91|Barcelona:92|Atletico Madrid:85|Athletic Club:76|Villarreal:77|Real Betis:74|Real Sociedad:71|Celta Vigo:68|Sevilla:67|Valencia:66|Girona:65|Osasuna:64|Rayo Vallecano:64|Mallorca:62|Getafe:62|Espanyol:63|Alaves:60|Elche:58|Levante:57|Real Oviedo:55" },
  sa: { name: "Serie A", country: "Italy", flag: "🇮🇹", short: "SA", ucl: 4, uel: 2, rel: 3, teams: "Inter:88|Napoli:85|Juventus:82|AC Milan:82|Atalanta:80|AS Roma:79|Lazio:75|Como:76|Bologna:74|Fiorentina:72|Torino:66|Udinese:64|Genoa:62|Cagliari:60|Sassuolo:61|Parma:59|Lecce:57|Hellas Verona:57|Cremonese:56|Pisa:55" },
  bl: { name: "Bundesliga", country: "Germany", flag: "🇩🇪", short: "BL", ucl: 4, uel: 2, rel: 2, teams: "Bayern München:92|Borussia Dortmund:83|Bayer Leverkusen:82|RB Leipzig:80|Eintracht Frankfurt:77|VfB Stuttgart:77|SC Freiburg:72|Mainz 05:68|Wolfsburg:67|Borussia Mönchengladbach:67|Werder Bremen:66|Hoffenheim:69|Union Berlin:65|Augsburg:63|FC Köln:62|Hamburger SV:62|St. Pauli:59|Heidenheim:57" },
  pt: { name: "Primeira Liga", country: "Portugal", flag: "🇵🇹", short: "PT", ucl: 2, uel: 2, rel: 2, teams: "Benfica:84|FC Porto:84|Sporting CP:85|Braga:76|Vitória SC:68|Famalicão:64|Gil Vicente:62|Moreirense:60|Estoril:60|Casa Pia:58|Rio Ave:59|Arouca:57|Santa Clara:58|Nacional:55|Estrela Amadora:55|Alverca:54|Tondela:53|AVS:52" },
  nl: { name: "Eredivisie", country: "Netherlands", flag: "🇳🇱", short: "ED", ucl: 2, uel: 2, rel: 2, teams: "PSV:85|Feyenoord:83|Ajax:81|AZ Alkmaar:76|FC Twente:73|FC Utrecht:72|NEC Nijmegen:68|Go Ahead Eagles:66|Heerenveen:64|Sparta Rotterdam:62|Fortuna Sittard:61|PEC Zwolle:60|Groningen:62|NAC Breda:59|Heracles:58|Excelsior:56|Telstar:55|FC Volendam:55" },
  ma: { name: "Botola Pro", country: "Morocco", flag: "🇲🇦", short: "BP", ucl: 2, uel: 2, rel: 2, teams: "Raja Casablanca:78|Wydad Casablanca:78|AS FAR:80|RS Berkane:79|FUS Rabat:72|Maghreb de Fès:70|Hassania Agadir:66|Difaâ El Jadida:65|Olympique Safi:66|IR Tanger:64|Union Touarga:62|CODM Meknès:61|KAC Kénitra:60|Olympic Dcheira:58|Renaissance Zemamra:59|Union Yacoub El Mansour:57" },
};
const EXTRA_UCL = "Club Brugge:74|Galatasaray:76|Fenerbahçe:74|Celtic:72|Olympiacos:72|Slavia Praha:70|Bodø/Glimt:70|FC Copenhagen:70|Qarabağ:66";
const UCL_PICK = ["Paris Saint-Germain", "Marseille", "Monaco", "Lille", "Liverpool", "Arsenal", "Manchester City", "Chelsea", "Newcastle", "Tottenham", "Real Madrid", "Barcelona", "Atletico Madrid", "Athletic Club", "Villarreal", "Inter", "Napoli", "Juventus", "Atalanta", "Bayern München", "Borussia Dortmund", "Bayer Leverkusen", "Eintracht Frankfurt", "Benfica", "Sporting CP", "PSV", "Ajax"];
const FN = ["Léo", "Adam", "Noah", "Yanis", "Ilyes", "Mateo", "Lucas", "Rayan", "Samuel", "Hugo", "Enzo", "Nabil", "Tiago", "Marco", "Jonas", "Elias", "Kenji", "Oscar", "Amine", "Diego", "Felix", "Malik", "Nico", "Sacha"];
const LN = ["Moreau", "Benali", "Okafor", "Lindqvist", "Rossi", "Navarro", "Keller", "Mendes", "Diallo", "Haddad", "Costa", "Vidal", "Brandt", "Silva", "Ferreira", "Nakamura", "Laurent", "Kovač", "Mensah", "Ortega", "Dubois", "Amrani", "Varga", "Petit"];

interface World {
  comps: Competition[];
  teams: Record<string, Team>;
  compTeams: Record<string, string[]>;
  fixtures: Fixture[];
}

function roundRobin<T>(ids: T[]): [T, T][][] {
  const arr: (T | null)[] = [...ids];
  if (arr.length % 2) arr.push(null);
  const m = arr.length;
  const rounds: [T, T][][] = [];
  for (let r = 0; r < m - 1; r++) {
    const pairs: [T, T][] = [];
    for (let i = 0; i < m / 2; i++) {
      const a = arr[i];
      const b = arr[m - 1 - i];
      if (a != null && b != null) pairs.push(r % 2 ? [b, a] : [a, b]);
    }
    rounds.push(pairs);
    arr.splice(1, 0, arr.pop()!);
  }
  return rounds;
}

let cache: { world: World; day: string } | null = null;

export function buildWorld(now = new Date()): World {
  const teams: Record<string, Team> = {};
  const compTeams: Record<string, string[]> = {};
  const comps: Competition[] = [];
  const fixtures: Fixture[] = [];
  let tid = 1;
  const addTeam = (name: string, s: string, country: string, compId: string | null) => {
    const t: Team = { id: `d${tid++}`, name, country, compId, rating: +s };
    teams[t.id] = t;
    return t;
  };
  for (const [key, c] of Object.entries(RAW)) {
    const ts = c.teams.split("|").map((x) => {
      const [n, s] = x.split(":");
      return addTeam(n, s, c.country, key);
    });
    comps.push({ id: key, name: c.name, country: c.country, flag: c.flag, short: c.short, type: "league", zones: { ucl: c.ucl, uel: c.uel, rel: c.rel } });
    compTeams[key] = ts.map((t) => t.id);
  }
  const extra = EXTRA_UCL.split("|").map((x) => {
    const [n, s] = x.split(":");
    return addTeam(n, s, "Europe", null);
  });
  const all = Object.values(teams);
  comps.unshift({ id: "ucl", name: "Ligue des champions UEFA", nameEn: "UEFA Champions League", country: "Europe", flag: "🇪🇺", short: "UCL", type: "cup" });
  compTeams.ucl = [...UCL_PICK.map((n) => all.find((t) => t.name === n)!.id), ...extra.map((t) => t.id)];

  let fx = 1;
  const lam = (h: Team, a: Team) => {
    const ph = prior(h);
    const pa = prior(a);
    return [1.38 * ph.att * pa.def, 1.08 * pa.att * ph.def];
  };
  const mk = (compId: string, round: number, date: Date, h: string, a: string) => {
    const f: Fixture = { id: `df${fx++}`, compId, round, date: date.toISOString(), homeId: h, awayId: a, hs: null, as: null };
    if (date < now) {
      const r = rng(`res${compId}${h}-${a}${round}`);
      const [lh, la] = lam(teams[h], teams[a]);
      f.hs = samplePoisson(lh, r);
      f.as = samplePoisson(la, r);
    }
    fixtures.push(f);
  };
  const KICK = [[15, 0], [17, 0], [19, 0], [21, 0], [13, 30]];
  for (const c of comps) {
    if (c.type !== "league") continue;
    const first = roundRobin(compTeams[c.id]);
    const rounds = [...first, ...first.map((r) => r.map(([a, b]) => [b, a] as [string, string]))];
    rounds.forEach((pairs, ri) =>
      pairs.forEach(([h, a], pi) => {
        const d = new Date(Date.UTC(2026, 7, 16 + 7 * ri));
        const k = KICK[(pi + ri) % KICK.length];
        d.setUTCDate(d.getUTCDate() - (pi % 3 === 0 ? 1 : 0));
        d.setUTCHours(k[0] - 1, k[1]);
        mk(c.id, ri + 1, d, h, a);
      }),
    );
  }
  const days: [number, number, number?][] = [[8, 16], [8, 30], [9, 21], [10, 4], [10, 25], [11, 9], [0, 20, 2027], [0, 28, 2027]];
  roundRobin([...compTeams.ucl].sort((a, b) => hashStr("u" + a) - hashStr("u" + b)))
    .slice(0, 8)
    .forEach((pairs, ri) =>
      pairs.forEach(([h, a], pi) => {
        const [mo, dd, yy] = days[ri];
        mk("ucl", ri + 1, new Date(Date.UTC(yy ?? 2026, mo, dd + (pi % 2), pi % 3 === 0 ? 16 : 19, pi % 3 === 0 ? 45 : 0)), h, a);
      }),
    );
  fixtures.sort((x, y) => (x.date < y.date ? -1 : 1));
  return { comps, teams, compTeams, fixtures };
}

function world(): World {
  const day = new Date().toISOString().slice(0, 13); // rebuild hourly so results appear as time passes
  if (!cache || cache.day !== day) cache = { world: buildWorld(), day };
  return cache.world;
}

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export const demoProvider: DataProvider = {
  id: "demo",
  async listCompetitions() {
    return world().comps;
  },
  async getCompetition(id) {
    return world().comps.find((c) => c.id === id) ?? null;
  },
  async getTeams(compId) {
    const w = world();
    return (w.compTeams[compId] ?? []).map((id) => w.teams[id]);
  },
  async getFixtures(compId) {
    return world().fixtures.filter((f) => f.compId === compId);
  },
  async getTeam(id) {
    return world().teams[id] ?? null;
  },
  async searchTeams(q) {
    const qq = norm(q.trim());
    if (!qq) return [];
    return Object.values(world().teams)
      .filter((t) => norm(t.name).includes(qq))
      .sort((a, b) => (norm(a.name).startsWith(qq) ? 0 : 1) - (norm(b.name).startsWith(qq) ? 0 : 1) || (b.rating ?? 0) - (a.rating ?? 0))
      .slice(0, 10);
  },
  async getTeamFixtures(teamId) {
    return world().fixtures.filter((f) => f.homeId === teamId || f.awayId === teamId);
  },
  async getScorers(compId) {
    const w = world();
    const ids = w.compTeams[compId];
    if (!ids) return null;
    const r = rng("pl" + compId);
    const out: PlayerStat[] = [];
    for (const id of ids) {
      const fx = w.fixtures.filter((f) => f.compId === compId && f.hs != null && (f.homeId === id || f.awayId === id));
      const goals = fx.reduce((s, f) => s + (f.homeId === id ? f.hs! : f.as!), 0);
      for (let i = 0; i < 2; i++) {
        const share = i ? 0.18 + r() * 0.12 : 0.28 + r() * 0.2;
        out.push({
          name: `${FN[Math.floor(r() * FN.length)]} ${LN[Math.floor(r() * LN.length)]}`,
          teamId: id,
          goals: Math.round(goals * share),
          assists: Math.round(goals * (0.12 + r() * 0.16)),
          age: 19 + Math.floor(r() * 14),
        });
      }
    }
    return out;
  },
};
