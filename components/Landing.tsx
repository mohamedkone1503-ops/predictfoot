"use client";
/* eslint-disable @next/next/no-img-element */
// Marketing landing page (home page "/"; the app itself is on /app). Same section order and layout logic as a classic
// "prediction app" landing: hero with search, phone that scrolls with the page, competitions
// marquee, big example score, insight cards, split feature block, data banner, FAQ.
// Everything shown is PredictFoot's own: real app screenshots (public/landing), generated
// crests, live competitions and the real model counter from /api/track.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useApp } from "./App";
import { Logo } from "./icons";
import { TeamField } from "./TeamField";
import type { Competition, Team } from "@/lib/types";
import LOGO_SPOTS from "@/public/landing/logos.json";
import { InstallButtons } from "./InstallApp";
import { LegalLinks } from "./Legal";

const IMG = (n: string) => `/landing/${n}.webp`;

/** Scroll progress (0..1) of a tall element through the viewport, for sticky scenes. */
function useStageProgress(ref: React.RefObject<HTMLElement | null>) {
  const [p, setP] = useState(0);
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      raf = 0;
      const el = ref.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const span = r.height - window.innerHeight;
      setP(span > 0 ? Math.min(1, Math.max(0, -r.top / span)) : 0);
    };
    const on = () => {
      if (!raf) raf = requestAnimationFrame(tick);
    };
    tick();
    window.addEventListener("scroll", on, { passive: true });
    window.addEventListener("resize", on);
    return () => {
      window.removeEventListener("scroll", on);
      window.removeEventListener("resize", on);
      cancelAnimationFrame(raf);
    };
  }, [ref]);
  return p;
}

/** Adds .in to every [data-reveal] element once it enters the viewport. */
function useReveal() {
  useEffect(() => {
    const els = document.querySelectorAll<HTMLElement>("[data-reveal]");
    if (!("IntersectionObserver" in window)) {
      els.forEach((e) => e.classList.add("in"));
      return;
    }
    const io = new IntersectionObserver(
      (entries) =>
        entries.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add("in");
            io.unobserve(e.target);
          }
        }),
      { threshold: 0.18 },
    );
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, []);
}

function useInView<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setSeen(true), { threshold: 0.4 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return [ref, seen] as const;
}

type LogoSpot = { k: "t" | "c"; n: string; x: number; y: number; w: number; h: number; bg: string };
type Logos = { teams: Record<string, string>; comps: Record<string, string> };
// Bundled with the page so the generated crests in the screenshots are covered from the very first paint.
const SPOTS = LOGO_SPOTS as Record<string, LogoSpot[]>;

/** Official crests / emblems to lay over the phone screenshots (taken in demo mode). */
function useOfficialLogos() {
  const [l, setL] = useState<Logos | null>(null);
  useEffect(() => {
    let live = true;
    (async () => {
      const all = Object.values(SPOTS).flat();
      const t = [...new Set(all.filter((s) => s.k === "t").map((s) => s.n))].join("|");
      const c = [...new Set(all.filter((s) => s.k === "c").map((s) => s.n))].join("|");
      const j = await fetch(`/api/landing/logos?t=${encodeURIComponent(t)}&c=${encodeURIComponent(c)}`).then((r) => r.json());
      if (live) setL({ teams: j.teams ?? {}, comps: j.comps ?? {} });
    })().catch(() => null);
    return () => {
      live = false;
    };
  }, []);
  return l;
}

/** Official logo that only appears once its image has loaded (never a stand-in). */
function OfficialImg({ src }: { src: string }) {
  const [ok, setOk] = useState(false);
  return <img src={src} alt="" className={ok ? "on" : ""} onLoad={() => setOk(true)} />;
}

/**
 * A screenshot with the official logos placed exactly over the generated ones. Every spot is
 * covered from the first paint (neutral disc), and the official logo fades in once loaded.
 */
function Shot({ name, alt, logos }: { name: string; alt: string; logos: Logos | null }) {
  const spots = SPOTS[name] ?? [];
  return (
    <div className="lp-shot">
      <img src={IMG(name)} alt={alt} loading="lazy" />
      {spots.map((s, i) => {
        const url = logos ? (s.k === "t" ? logos.teams[s.n] : logos.comps[s.n]) : undefined;
        return (
          <span key={i} className={`lp-logo ${url ? "" : "lp-empty"}`} style={{ left: `${s.x}%`, top: `${s.y}%`, width: `${s.w}%`, height: `${s.h}%`, background: s.bg }}>
            {url && <OfficialImg src={url} />}
          </span>
        );
      })}
    </div>
  );
}

/** Official crest, or an empty slot of the same size while it loads (or if there is none). */
function OfficialCrest({ url, size }: { url: string | null; size: number }) {
  const [ok, setOk] = useState(false);
  return (
    <span className="lp-crest" style={{ width: size, height: size }}>
      {url && <img src={url} alt="" width={size} height={size} className={ok ? "on" : ""} onLoad={() => setOk(true)} />}
    </span>
  );
}

function Phone({ shot, logos, alt, className = "", style, children }: { shot?: string; logos?: Logos | null; alt: string; className?: string; style?: CSSProperties; children?: ReactNode }) {
  return (
    <div className={`lp-phone ${className}`} style={style}>
      <div className="lp-phone-screen">
        <div className="lp-status" aria-hidden="true">
          <span>9:41</span>
          <i className="lp-island" />
          <span className="lp-batt">
            <b />
          </span>
        </div>
        {children ?? (shot && <Shot name={shot} alt={alt} logos={logos ?? null} />)}
      </div>
    </div>
  );
}

/** Odometer: each digit is a 0-9 column that rolls to its value. */
function Odometer({ value, go }: { value: number; go: boolean }) {
  const digits = String(value).split("");
  return (
    <span className="lp-odo" aria-label={`${value} %`}>
      {digits.map((d, i) => (
        <span key={i} className="lp-odo-col" aria-hidden="true">
          <span style={{ transform: `translateY(${go ? -Number(d) * 10 : 0}%)`, transitionDelay: `${i * 120}ms` }}>
            {"0123456789".split("").map((n) => (
              <i key={n}>{n}</i>
            ))}
          </span>
        </span>
      ))}
      <span aria-hidden="true">%</span>
    </span>
  );
}

function ReadyPill({ label = "ANALYSE PRÊTE" }: { label?: string }) {
  return (
    <div className="lp-ready" data-reveal>
      <span className="lp-ball" aria-hidden="true">
        ⚽
      </span>
      <span className="lp-ready-txt">{label}</span>
    </div>
  );
}

const FLOAT_CRESTS = [
  { id: "psg", name: "Paris Saint-Germain", q: "Paris Saint-Germain", x: "16%", y: "14%", s: 92, d: 0.35, blur: 2 },
  { id: "rma", name: "Real Madrid", q: "Real Madrid", x: "80%", y: "8%", s: 78, d: 0.6, blur: 0 },
  { id: "fcb", name: "Barcelona", q: "Barcelona", x: "10%", y: "62%", s: 84, d: 0.8, blur: 0 },
  { id: "om", name: "Olympique de Marseille", q: "Marseille", x: "84%", y: "56%", s: 96, d: 0.45, blur: 1 },
  { id: "liv", name: "Liverpool", q: "Liverpool", x: "70%", y: "86%", s: 60, d: 1, blur: 3 },
  { id: "bay", name: "Bayern München", q: "Bayern", x: "24%", y: "92%", s: 58, d: 1.2, blur: 4 },
];

/** Real club crests from our data providers (same as in the app). Null until found: no stand-in. */
function useClubs(list: { id: string; name: string; q: string }[]) {
  const [found, setFound] = useState<Record<string, Team>>({});
  useEffect(() => {
    let live = true;
    Promise.all(
      list.map((c) =>
        fetch(`/api/teams/search?q=${encodeURIComponent(c.q)}`)
          .then((r) => r.json())
          .then((j) => [c.id, (j.teams as Team[] | undefined)?.find((t) => t.crestUrl) ?? null] as const)
          .catch(() => [c.id, null] as const),
      ),
    ).then((rows) => live && setFound(Object.fromEntries(rows.filter((x) => x[1]).map(([k, t]) => [k, t!]))));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (c: { id: string }) => found[c.id] ?? null;
}

type Accuracy = { matches: number; safe: { hits: number; total: number; pct: number | null }; replayed: number; minP: number };
const fr = (n: number, d = 0) => n.toLocaleString("fr-FR", { minimumFractionDigits: d, maximumFractionDigits: d });
/** Rounds down for "plus de N" claims (1 274 -> 1 000, 23 480 -> 23 000). */
const floorNice = (n: number) => (n >= 10000 ? Math.floor(n / 1000) * 1000 : n >= 1000 ? Math.floor(n / 500) * 500 : Math.floor(n / 100) * 100);

/** Featured quote (headline testimonial). The signature is a constant so it can be changed in one place. */
const FEATURED_QUOTE = {
  headline: ["Ce n'est pas juste un site de pronostics.", "C'est un outil pour mieux réfléchir avant de parier."],
  body: "C'est ce qui m'a intéressé chez PredictFoot. Je peux consulter les analyses, comprendre les statistiques et avoir une meilleure vision des rencontres avant de prendre mes décisions.",
  name: "Mohamed",
  role: "Utilisateur PredictFoot",
};

function FeaturedQuote() {
  const q = FEATURED_QUOTE;
  return (
    <section className="lp-quote" aria-label="Témoignage">
      <figure className="lp-quote-card" data-reveal>
        <span className="lp-quote-mark" aria-hidden="true">“</span>
        <blockquote>
          <p className="lp-quote-big">
            {q.headline[0]} <em>{q.headline[1]}</em>
          </p>
          <p className="lp-quote-body">{q.body}</p>
        </blockquote>
        <figcaption>
          <span className="lp-quote-av" aria-hidden="true">{q.name.charAt(0)}</span>
          <span className="lp-quote-who">
            <b>{q.name}</b>
            <small>{q.role}</small>
          </span>
        </figcaption>
      </figure>
    </section>
  );
}

/** Real user reviews (sent by Mohamed). To add one, append an entry and place <Review category="…" /> where it fits on the page. */
const REVIEWS: { stars: number; category: string; title: string; text: string; name: string }[] = [
  {
    stars: 5,
    category: "Analyse",
    title: "Je ne joue plus comme avant !",
    text: "Avant, je prenais mes décisions un peu au hasard. Maintenant, je prends le temps de regarder les analyses et les statistiques avant de faire mes tickets. PredictFoot m'aide vraiment à mieux préparer mes paris.",
    name: "Christian",
  },
  {
    stars: 5,
    category: "Gain de temps",
    title: "Tout est regroupé au même endroit",
    text: "Je passais beaucoup de temps à chercher les statistiques sur plusieurs sites. Avec PredictFoot, j'ai les informations essentielles au même endroit. C'est beaucoup plus pratique.",
    name: "Ibrahim",
  },
  {
    stars: 5,
    category: "Expérience",
    title: "Une autre manière d'aborder les matchs",
    text: "Ce que j'aime, c'est de pouvoir consulter les analyses avant de prendre une décision. On ne peut jamais prévoir le football à 100 %, mais avoir des données pour réfléchir, ça change beaucoup de choses.",
    name: "Kevin Kouamé",
  },
  {
    stars: 5,
    category: "Statistiques",
    title: "Enfin des analyses faciles à comprendre",
    text: "Je ne suis pas un expert en statistiques. Pourtant, j'arrive facilement à comprendre les informations proposées. L'interface est simple et je retrouve rapidement ce que je cherche.",
    name: "Jean-Philippe",
  },
  {
    stars: 5,
    category: "Discipline",
    title: "J'apprends à être plus sélectif",
    text: "Avant, je voulais absolument jouer plusieurs matchs chaque jour. Maintenant, je prends davantage le temps de comparer et je préfère parfois ne pas miser quand les informations ne sont pas convaincantes.",
    name: "Céline",
  },
  {
    stars: 5,
    category: "Simplicité",
    title: "Un outil intéressant pour les passionnés",
    text: "Je suis beaucoup de championnats et je cherchais un moyen de mieux organiser mes analyses. PredictFoot me permet de gagner du temps et de consulter les informations plus facilement.",
    name: "Serge N'Guessan",
  },
];

/** French typography: no line break before % ! ? : ; */
const nb = (t: string) => t.replace(/ ([%!?:;])/g, "\u00a0$1");

/** One review card, placed next to the landing section that matches its theme (looked up by category). */
function Review({ category, side = "c" }: { category: string; side?: "l" | "r" | "c" }) {
  const r = REVIEWS.find((x) => x.category === category);
  if (!r) return null;
  return (
    <section className={`lp-rev-solo ${side}`} aria-label={`Avis de ${r.name}`}>
      <figure className="lp-rev" data-reveal>
        <div className="lp-rev-top">
          <span className="lp-rev-stars" aria-label={`${r.stars} étoiles sur 5`}>
            {"★".repeat(r.stars)}
            <i>{"★".repeat(5 - r.stars)}</i>
          </span>
          <span className="lp-rev-cat">{r.category}</span>
        </div>
        <blockquote>
          <b>« {nb(r.title)} »</b>
          <p>« {nb(r.text)} »</p>
        </blockquote>
        <figcaption>
          <span className="lp-rev-av" aria-hidden="true">{r.name.charAt(0)}</span>
          <span className="lp-quote-who">
            <b>{r.name}</b>
            <small>Utilisateur PredictFoot</small>
          </span>
        </figcaption>
      </figure>
    </section>
  );
}

const INSIGHTS: { tag: string; icon: string; text: string }[] = [
  { tag: "Scénario IA", icon: "📌", text: "Le PSG devrait prendre l'initiative et installer son jeu dans la moitié adverse. Avec 2,3 buts attendus, la pression offensive sera constante." },
  { tag: "Probabilités 1N2", icon: "📈", text: "Victoire Paris 72 %, nul 17 %, victoire Marseille 11 %. Score le plus probable : 2-0." },
  { tag: "Buts", icon: "🥅", text: "Plus de 1,5 but : 80 %. Les deux équipes marquent : 47 %. Moins de 2,5 buts : 42 %." },
  { tag: "Buteurs", icon: "👟", text: "Les buteurs, passeurs, cartons, corners et tirs cadrés les plus probables, joueur par joueur." },
  { tag: "Combiné IA", icon: "🎟️", text: "Prudent, équilibré ou audacieux : l'IA te propose trois combinés et t'explique chaque sélection." },
  { tag: "Forme récente", icon: "📊", text: "Les 5 derniers matchs, toutes compétitions ou championnat seul, avec les points forts de chaque équipe." },
  { tag: "Mi-temps", icon: "⏱️", text: "Mi-temps / fin de match, score à la pause et handicaps asiatiques, calculés par le même modèle." },
  { tag: "Confiance", icon: "🎯", text: "Une note de confiance claire pour savoir quand le modèle est sûr de lui… et quand il vaut mieux passer." },
  { tag: "Comparaison", icon: "⚖️", text: "Attaque, défense, forme, face-à-face : les deux équipes comparées sur une seule barre." },
];

const MORE: { kicker: string; title: string; text: string; bullets: string[]; img: string; href?: string }[] = [
  {
    kicker: "Plus de marchés",
    title: "Tous les paris, pas seulement le 1N2.",
    text: "Double chance, remboursé si nul, mi-temps/fin, score à la pause, handicaps, nombre exact de buts, clean sheet… et les marchés joueurs.",
    bullets: ["Buteurs, premier buteur et passeurs", "Cartons, corners et tirs cadrés", "Chaque pourcentage vient du même modèle"],
    img: "marches",
  },
  {
    kicker: "Combinés IA",
    title: "Trois combinés suggérés pour chaque match.",
    text: "Prudent, équilibré, audacieux : l'IA assemble les sélections les plus cohérentes, calcule la vraie chance que tout passe et la cote juste.",
    bullets: ["Chance réelle de réussite", "Cote juste pour repérer la valeur", "Explication de chaque choix"],
    img: "combines-ia",
  },
  {
    kicker: "Combinés du jour",
    title: "Les combinés les plus sûrs de la journée.",
    text: "Chaque matin, le modèle parcourt tous les matchs du jour et garde les paris les plus probables pour construire des combinés de 2, 3 ou 4 matchs.",
    bullets: ["Plusieurs championnats mélangés", "Probabilité affichée pour chaque sélection", "Mis à jour tous les jours"],
    img: "combines-du-jour",
  },
  {
    kicker: "Scanner IA · nouveau",
    title: "Photographie ton coupon, l'IA fait le reste.",
    text: "Prends en photo ou importe la capture de ton ticket : l'IA le lit tout seul, retrouve chaque match, analyse chaque sélection et te rend un verdict clair, avec des alternatives plus solides.",
    bullets: ["Lecture automatique de la photo ou de la capture", "Chaque sélection analysée, la plus fragile repérée", "Verdict de l'IA et alternatives plus sûres"],
    img: "scanner-ia",
    href: "/combo/scan",
  },
  {
    kicker: "Analyse mon combiné",
    title: "La vérité sur ton combiné, avant de le jouer.",
    text: "Colle ton coupon ou compose-le : l'IA calcule la vraie chance que tout passe, donne une note de risque et te propose une alternative plus sûre.",
    bullets: ["Jusqu'à 12 sélections", "Note de risque expliquée", "Alternative plus solide proposée"],
    img: "verite-combine",
  },
  {
    kicker: "Assistant IA",
    title: "Un analyste dans ta poche, sur toutes les pages.",
    text: "Pose n'importe quelle question foot : les gros matchs de la semaine, les buteurs probables, un handicap asiatique expliqué, ton combiné noté.",
    bullets: ["Répond avec les chiffres du modèle", "Disponible partout dans l'app", "En français, anglais et espagnol"],
    img: "assistant",
  },
  {
    kicker: "Carnet de paris",
    title: "Ton vrai bilan, ton budget sous contrôle.",
    text: "Note tes paris, suis ton bilan réel et ton rendement, et fixe une limite mensuelle : on te prévient à 80 % et quand elle est atteinte.",
    bullets: ["En euros ou en FCFA", "Bilan et ROI calculés pour toi", "Alerte de budget"],
    img: "carnet",
  },
  {
    kicker: "Coupes",
    title: "Le tableau final de chaque coupe.",
    text: "Des huitièmes à la finale, le modèle simule toute la phase finale et donne les chances de chaque équipe à chaque tour.",
    bullets: ["Coupes d'Europe et coupes nationales", "Chances de qualification par tour", "Mis à jour après chaque match"],
    img: "tableau-final",
  },
];

/** "Nous vs les autres": only what PredictFoot really does today (no odds comparison, no price claims). */
const VERSUS: { topic: string; them: string; us: string }[] = [
  { topic: "Les résultats", them: "Captures des gains, les pertes disparaissent.", us: "Réussite calculée sur tous les matchs, ratés compris." },
  { topic: "Le pourquoi", them: "« Fais-moi confiance », sans explication.", us: "Probabilités et scénario expliqués par l'IA PredictFoot." },
  { topic: "Le choix du jour", them: "Le même « 100 % sûr » chaque jour.", us: "Indice de fiabilité 0‑100 pour chaque match." },
  { topic: "Ton combiné", them: "Grosse cote pour faire rêver.", us: "Vraie chance que tout passe + alternative plus sûre." },
  { topic: "Ton coupon", them: "Ils te vendent le leur.", us: "Scanner IA : ton ticket vérifié, maillon faible repéré." },
  { topic: "Le timing", them: "« Pronos » sur des matchs déjà commencés.", us: "Matchs commencés retirés automatiquement." },
];

const FAQ: [string, string][] = [
  ["PredictFoot est-il gratuit ?", "Oui, tu peux créer un compte et découvrir les analyses gratuitement. Les offres payantes débloquent les probabilités détaillées, tous les marchés, les combinés et l'assistant IA."],
  ["Comment fonctionnent les analyses IA ?", "Notre modèle statistique est calibré sur des milliers de matchs réels : chaque match est rejoué avec uniquement les données connues avant le coup d'envoi, pour corriger et calibrer le modèle en continu. Il croise la forme, l'attaque, la défense et les confrontations, simule le match, puis rédige les scénarios et les explications à partir de ces chiffres, sans les inventer."],
  ["C'est quoi un value bet ?", "Un pari dont la cote est plus haute que sa vraie chance de passer. Si notre modèle donne 50 % de chances à une équipe, la cote juste est 2,00 ; un bookmaker qui propose 2,40 paie trop, c'est +20 % de value. Quand une cote dépasse nettement la cote juste du modèle, PredictFoot la signale, te conseille une mise prudente et publie le bilan réel de tous ses value bets."],
  ["Est-ce que PredictFoot permet de parier ?", "Non. PredictFoot n'est pas un site de paris : on ne prend aucune mise. On t'aide à comprendre un match et à juger un pari, et le carnet t'aide à garder un budget."],
  ["Les données sont-elles fiables ?", "Les matchs, classements et statistiques viennent de fournisseurs de données football reconnus et sont mis à jour en continu. Notre précision est recalculée chaque semaine sur les vrais résultats, et affichée telle quelle en haut de cette page."],
  ["Quelles compétitions sont couvertes ?", "Aujourd'hui : la Ligue des champions et les grands championnats européens (Premier League, Liga, Serie A, Bundesliga, Ligue 1, Eredivisie, Liga Portugal). D'autres compétitions arriveront ensuite."],
  ["Puis-je payer en FCFA ?", "Le carnet de paris fonctionne déjà en euros et en FCFA. Le paiement par Mobile Money arrive bientôt."],
  ["Et le jeu responsable ?", "Un pronostic n'est jamais une certitude. Ne mise que ce que tu peux te permettre de perdre et fixe-toi une limite mensuelle dans le carnet de paris. Les paris sont interdits aux mineurs."],
];

/**
 * Promises that need paid data. They show up by themselves once the data is really loaded
 * (extra competitions in /api/competitions/active, bookmaker odds in /api/value/status),
 * and stay hidden until then, so the page never promises what the app can't show.
 */
const EXTRA_COMP_RE = /botola|saudi|major league soccer|\bmls\b/i;
const FAQ_ODDS = "Un pari dont la cote est plus haute que sa vraie chance de passer. Si notre modèle donne 50 % de chances à une équipe, la cote juste est 2,00 ; un bookmaker qui propose 2,40 paie trop, c'est +20 % de value. PredictFoot compare chaque jour les cotes de plusieurs bookmakers à son modèle, te conseille une mise prudente et publie le bilan réel de tous ses value bets.";
const FAQ_COMPS_EXTRA = "Les grands championnats européens, les coupes d'Europe, les coupes nationales, mais aussi la Botola Pro, la Saudi Pro League, la MLS et bien d'autres.";
const SPLIT_COMPS = "Ligue des champions et grands championnats européens : tout est au même endroit.";
const SPLIT_COMPS_EXTRA = "Championnats européens, coupes nationales, Botola Pro, Saudi Pro League, MLS : tout est au même endroit.";

/**
 * Sélection 90 before its live record exists: walk-forward replay of the rule (lib/selection.ts)
 * on every match of Sept-Dec 2026 in the 8 main competitions, measured 2026-12-05. Shown as a
 * simulation, with its sample, until the public record (pick_log) has `liveFrom` settled picks.
 */
const S90_SIM = { hits: 85, total: 91, pct: 93, liveFrom: 50 };

export function Landing() {
  const app = useApp();
  const router = useRouter();
  const stage = useRef<HTMLElement>(null);
  const p = useStageProgress(stage);
  const [comps, setComps] = useState<Competition[] | null>(null);
  const [acc, setAcc] = useState<Accuracy | null>(null);
  const [odds, setOdds] = useState(false);
  const [s90, setS90] = useState<{ hits: number; total: number; pct: number | null } | null>(null);
  const logos = useOfficialLogos();
  const club = useClubs([...FLOAT_CRESTS, { id: "s-psg", name: "Paris Saint-Germain", q: "Paris Saint-Germain" }, { id: "s-om", name: "Olympique de Marseille", q: "Marseille" }]);
  const [allInsights, setAllInsights] = useState(false);
  const [open, setOpen] = useState<number | null>(3);
  const [scoreRef, scoreSeen] = useInView<HTMLDivElement>();
  useReveal();

  useEffect(() => {
    fetch("/api/competitions/active").then((r) => r.json()).then((j) => setComps(j.competitions ?? []), () => setComps([]));
    fetch("/api/accuracy").then((r) => r.json()).then((j) => (typeof j?.matches === "number" ? setAcc(j) : null), () => null);
    fetch("/api/picks/record?rule=select90&days=90").then((r) => (r.ok ? r.json() : null)).then((j) => (j && typeof j.total === "number" ? setS90(j) : null), () => null);
    fetch("/api/value/status").then((r) => r.json()).then((j) => setOdds(j?.odds === true), () => null);
  }, []);

  const login = () => (app.user ? router.push("/app") : app.openModal({ kind: "auth", mode: "login" }));
  const marquee = comps && comps.length ? comps : null;
  const extraComps = Boolean(comps?.some((c) => EXTRA_COMP_RE.test(c.name)));
  const faq = FAQ.map(([q, a]): [string, string] => [q, odds && q.startsWith("C'est quoi un value bet") ? FAQ_ODDS : extraComps && q.startsWith("Quelles compétitions") ? FAQ_COMPS_EXTRA : a]);
  // Sélection 90: the live public record takes over from the replay once it has 50 settled picks.
  const s90Live = s90 && s90.total >= S90_SIM.liveFrom && s90.pct != null ? s90 : null;
  const s90Pct = s90Live ? s90Live.pct! : S90_SIM.pct;
  const replayed = acc && acc.replayed >= 100 ? fr(floorNice(acc.replayed)) : null;

  // Hero phone: rises, then its screen scrolls through a real analysis.
  const rise = Math.min(1, p / 0.2);
  const scroll = Math.min(1, Math.max(0, (p - 0.08) / 0.84));
  const toastIn = p > 0.3;

  return (
    <div className="lp">
      <header className="lp-nav">
        <Link href="/" className="lp-brand" aria-label="PredictFoot">
          <Logo size={32} />
          <b>
            Predict<span>Foot</span>
          </b>
        </Link>
        <div className="lp-nav-r">
          <span className="lp-lang" title="Français">
            🇫🇷 Français
          </span>
          <InstallButtons />
          <button className="lp-login" onClick={login}>
            <span aria-hidden="true">»</span> {app.user ? "MON ESPACE" : "CONNEXION"}
          </button>
          <Link className="btn primary sm lp-open" href="/app">
            Ouvrir l&apos;app
          </Link>
        </div>
      </header>

      {/* 1. Hero */}
      <section className="lp-hero lp-stadium">
        <div className="lp-hero-in">
          <div className="lp-badge lp-intro">
            <span>⚡</span> Analyse IA · 1N2, buts, buteurs, combinés
          </div>
          <h1 className="lp-h1 lp-intro">
            Prédis chaque match avant le <em>coup d&apos;envoi.</em>
          </h1>
          <p className="lp-lead lp-intro">
            Un modèle statistique calibré sur des milliers de matchs réels, expliqué par l'IA, pour te donner des analyses claires : probabilités, scénarios et statistiques avancées pour anticiper chaque résultat.
          </p>
          <div className="lp-search lp-intro">
            <TeamField floating id="lp-team" placeholder="Cherche une équipe (ex : PSG, Real Madrid, ASEC…)" value={null} onPick={(t) => t && router.push(`/app?a=${encodeURIComponent(t.id)}`)} />
          </div>
          <p className="lp-proof lp-intro">
            <a href="#selection-90">
              <b>{fr(s90Pct, s90Live ? 1 : 0)} %</b> de paris gagnants sur notre Sélection 90 ·{" "}
              {s90Live ? <>{fr(s90Live.hits)}/{fr(s90Live.total)} · bilan réel</> : <>{S90_SIM.hits}/{S90_SIM.total} · simulation sept.-déc.</>}
            </a>
          </p>
        </div>
      </section>

      {/* 2. Phone that scrolls with the page */}
      <section className="lp-stage" ref={stage}>
        <div className="lp-sticky">
          {FLOAT_CRESTS.map((c) => (
            <div
              key={c.id}
              className="lp-float"
              style={{ left: c.x, top: c.y, filter: c.blur ? `blur(${c.blur}px)` : undefined, transform: `translate(-50%, calc(-50% + ${(0.5 - p) * 220 * c.d}px)) rotate(${(p - 0.5) * 24 * c.d}deg)` }}
              aria-hidden="true"
            >
              {club(c) && <OfficialCrest url={club(c)!.crestUrl!} size={c.s} />}
            </div>
          ))}
          <div className={`lp-toast l ${toastIn ? "in" : ""}`} aria-hidden="true">
            <Logo size={22} />
            <div>
              <small>PREDICTFOOT · maintenant</small>
              <b>PSG – Marseille</b>
              <span>Victoire PSG 72 % · score probable 2-0</span>
            </div>
          </div>
          <div className={`lp-toast r ${toastIn ? "in" : ""}`} aria-hidden="true">
            <Logo size={22} />
            <div>
              <small>PREDICTFOOT · combiné du jour</small>
              <b>Combiné 3 matchs prêt</b>
              <span>76 % de chances · cote juste 1,31</span>
            </div>
          </div>
          <Phone alt="Analyse PredictFoot PSG – Marseille" className="lp-hero-phone" style={{ transform: `translateY(${(1 - rise) * 22}vh) scale(${0.92 + rise * 0.08})` }}>
            <div className="lp-scroll-shot" style={{ transform: `translateY(${-scroll * 82}%)` }}>
              <Shot name="analyse" alt="Écran d'analyse de match PredictFoot" logos={logos} />
              <Shot name="resultat-long" alt="Résultat d'une analyse PredictFoot" logos={logos} />
            </div>
          </Phone>
        </div>
      </section>

      {/* 2b. Us vs them: why PredictFoot instead of a Telegram group */}
      <section className="lp-vs" id="pourquoi">
        <div className="lp-vs-in">
          <span className="lp-kicker" data-reveal>PredictFoot vs groupes Telegram &amp; pronostiqueurs</span>
          <h2 className="lp-h2" data-reveal>
            Eux vendent un coupon. <em>Nous montrons les chiffres.</em>
          </h2>
          <div className="lp-vs-table" role="table" aria-label="Comparaison entre PredictFoot et les groupes de pronostics" data-reveal>
            <div className="lp-vs-head" role="row">
              <span role="columnheader" className="lp-vs-topic-h" />
              <span role="columnheader" className="lp-vs-them-h">Groupes &amp; pronostiqueurs</span>
              <span role="columnheader" className="lp-vs-us-h">
                <Logo size={18} /> PredictFoot
              </span>
            </div>
            {VERSUS.map((r) => (
              <div className="lp-vs-row" role="row" key={r.topic}>
                <span role="rowheader" className="lp-vs-topic">{r.topic}</span>
                <span role="cell" className="lp-vs-them"><i aria-hidden="true">✕</i>{r.them}</span>
                <span role="cell" className="lp-vs-us"><i aria-hidden="true">✓</i>{r.us}</span>
              </div>
            ))}
          </div>
          <p className="lp-vs-note" data-reveal>
            Pas de « 100 % sûr » chez nous : des chances chiffrées, et les ratés comptent autant que les gains.
          </p>
          <div className="lp-vs-cta" data-reveal>
            <Link className="btn primary" href="/app">Essayer gratuitement</Link>
          </div>
        </div>
      </section>

      {/* 2b'. Sélection 90: the strict daily selection and its success rate */}
      <section className="lp-s90" id="selection-90">
        <div className="lp-s90-in">
          <span className="lp-kicker" data-reveal>Sélection 90 · nos paris les plus sûrs</span>
          <h2 className="lp-h2" data-reveal>
            {fr(s90Pct, s90Live ? 1 : 0)} % de paris gagnants. <em>Et tu peux tous les vérifier.</em>
          </h2>
          <div className="lp-s90-stat" data-reveal>
            <b>{fr(s90Pct, s90Live ? 1 : 0)}<small>%</small></b>
            <span>
              {s90Live ? (
                <>{fr(s90Live.hits)} paris gagnés sur {fr(s90Live.total)}<br />bilan réel, 90 derniers jours</>
              ) : (
                <>{S90_SIM.hits} paris gagnés sur {S90_SIM.total}<br />simulation, sept.-déc. 2026</>
              )}
            </span>
          </div>
          <p className="lp-lead" data-reveal>
            Chaque jour, notre modèle passe tous les matchs au crible et ne garde que ceux où tout concorde : un indice de fiabilité d&apos;au moins 70 et au moins 90&nbsp;% de chances. Un ou deux paris par jour, pas plus. Quand rien n&apos;est assez sûr, on ne te propose rien.
          </p>
          <ul className="lp-s90-list" data-reveal>
            <li><i aria-hidden="true">✓</i>1 à 2 paris sélectionnés pour toi chaque jour</li>
            <li><i aria-hidden="true">✓</i>Enregistrés avec l&apos;heure avant le coup d&apos;envoi, notés après le match</li>
            <li><i aria-hidden="true">✓</i>Bilan public : les ratés comptent autant que les gains</li>
          </ul>
          <div className="lp-s90-cta" data-reveal>
            <Link className="btn primary" href="/pricing">Débloquer la Sélection 90</Link>
            <Link className="btn" href="/bilan">Voir le bilan</Link>
          </div>
          <p className="lp-s90-note" data-reveal>
            {s90Live
              ? "Bilan réel : chaque pari de la Sélection 90 est enregistré avant le match puis noté, sans exception. Paris à petite cote (double chance ou plus de 1,5 but). Les résultats passés ne garantissent pas les prochains."
              : `Simulation : notre modèle rejoué sur ${S90_SIM.total} matchs (sept.-déc. 2026, 8 championnats) sans connaître les résultats. Paris à petite cote (double chance ou plus de 1,5 but). Le bilan réel, tenu en direct, prend le relais dès ${S90_SIM.liveFrom} paris notés. Les résultats passés ne garantissent pas les prochains.`}
          </p>
        </div>
      </section>

      {/* 2c. Featured testimonial, right after the comparison */}
      <FeaturedQuote />

      {/* 3. Competitions + marquee */}
      <section className="lp-comps">
        <h2 className="lp-h2" data-reveal>
          {replayed ? (
            <>
              Nous analysons plus de <em>{replayed} matchs</em>
            </>
          ) : (
            <>
              Nous analysons <em>des milliers de matchs</em>
            </>
          )}
        </h2>
        <p className="lp-lead" data-reveal>
          Chaque match est rejoué avec les seules données connues avant le coup d&apos;envoi, pour vérifier le modèle sur de vrais résultats.
        </p>
        <div className="lp-marquee" aria-label="Compétitions couvertes">
          <div className="lp-track">
            {[0, 1].map((k) => (
              <div className="lp-track-set" key={k} aria-hidden={k === 1}>
                {(marquee ?? FALLBACK_COMPS).map((c) => (
                  <span className="lp-comp" key={`${k}-${c.id}`}>
                    {c.emblemUrl ? <img src={c.emblemUrl} alt="" loading="lazy" /> : <span className="lp-comp-flag">{c.flag}</span>}
                    {c.name}
                  </span>
                ))}
              </div>
            ))}
          </div>
        </div>
      </section>

      <Review category="Gain de temps" side="l" />

      {/* 4. Big example score */}
      <section className="lp-score lp-stadium alt">
        <div className="lp-score-in" ref={scoreRef}>
          <div className="lp-score-teams" data-reveal>
            <OfficialCrest url={club({ id: "s-psg" })?.crestUrl ?? null} size={64} />
            <h2 className="lp-big">
              PSG <span>2 - 0</span> OM
            </h2>
            <OfficialCrest url={club({ id: "s-om" })?.crestUrl ?? null} size={64} />
          </div>
          <p className="lp-lead" data-reveal>
            Forme, attaque, défense, confrontations et milliers de simulations : chaque match est passé au crible pour sortir le score le plus probable.
          </p>
          <div className="lp-pcts">
            {[
              [72, "Victoire PSG"],
              [17, "Match nul"],
              [11, "Victoire OM"],
            ].map(([v, l]) => (
              <div key={l as string}>
                <div className="lp-pct">
                  <Odometer value={v as number} go={scoreSeen} />
                </div>
                <small>{l}</small>
              </div>
            ))}
          </div>
          <ReadyPill />
          <p className="lp-note">Exemple d&apos;analyse. Ouvre l&apos;app pour obtenir l&apos;analyse complète du match.</p>
        </div>
      </section>

      <Review category="Analyse" side="r" />

      {/* 5. What the analysis gives you (card wall) */}
      <section className="lp-wall">
        <div className="lp-avatars" aria-hidden="true">
          {["📈", "📌", "👟", "🎟️", "🎯"].map((e) => (
            <span key={e}>{e}</span>
          ))}
        </div>
        <h2 className="lp-h2" data-reveal>
          Ce que l&apos;IA te donne <em>avant chaque match</em>
        </h2>
        <p className="lp-lead" data-reveal>
          Pas juste un pronostic : une vraie analyse, claire et rapide à lire.
        </p>
        <ReadyPill />
        <div className={`lp-cards ${allInsights ? "all" : ""}`}>
          {INSIGHTS.map((c, i) => (
            <article className="lp-card" key={c.tag} data-reveal style={{ transitionDelay: `${(i % 3) * 90}ms` }}>
              <p>{c.text}</p>
              <footer>
                <span className="lp-card-ic">{c.icon}</span>
                <b>{c.tag}</b>
              </footer>
            </article>
          ))}
          {!allInsights && (
            <button className="lp-more" onClick={() => setAllInsights(true)}>
              Voir tout
            </button>
          )}
        </div>
      </section>

      <Review category="Statistiques" side="l" />

      {/* 6. Split: AI analyses + competitions phone */}
      <section className="lp-split">
        <div className="lp-split-txt">
          <h2 className="lp-h2 left" data-reveal>
            Des analyses IA pour <em>anticiper chaque match.</em>
          </h2>
          <p className="lp-lead left" data-reveal>
            Notre modèle est vérifié match après match : chaque match de la saison est rejoué un par un, avec seulement les données connues avant le coup d&apos;envoi, pour ajuster le modèle. {extraComps ? SPLIT_COMPS_EXTRA : SPLIT_COMPS}
          </p>
          <ReadyPill />
        </div>
        <div className="lp-split-phone" data-reveal>
          <Phone shot="competitions" logos={logos} alt="Liste des compétitions dans PredictFoot" />
        </div>
      </section>

      <Review category="Simplicité" side="r" />

      {/* 6a. Safest matches of the day (reliability index) */}
      <section className="lp-value lp-safe" id="plus-surs">
        <div className="lp-value-in">
          <div className="lp-value-txt">
            <span className="lp-kicker" data-reveal>Nouveau · Les plus sûrs du jour</span>
            <h2 className="lp-h2 left" data-reveal>
              Ne parcours plus des centaines de matchs. <em>Commence par les plus solides.</em>
            </h2>
            <p className="lp-lead left" data-reveal>
              Chaque match du jour reçoit un indice de fiabilité de 0 à 100. Il mesure si l&apos;analyse repose sur du solide : assez de données, des équipes régulières, des statistiques qui vont dans le même sens et des probabilités nettes. Calculé sans IA, uniquement à partir des matchs déjà joués.
            </p>
            <ul className="lp-value-list" data-reveal>
              <li><b>🛡️ Classement du jour</b> du match le plus solide au plus fragile.</li>
              <li><b>🎯 1 ou 2 marchés</b> par match, seulement là où les chiffres tiennent vraiment.</li>
              <li><b>💬 Une phrase claire</b> qui dit pourquoi, et le point de vigilance.</li>
              <li><b>🏷️ Un badge</b> de fiabilité sur les matchs et dans chaque analyse.</li>
            </ul>
            <div className="lp-value-cta" data-reveal>
              <Link className="btn primary" href="/surs">🛡️ Voir les plus sûrs du jour</Link>
              <span className="faint">1 offert chaque jour avec un compte gratuit · classement complet pour les abonnés</span>
            </div>
          </div>
          <div className="lp-ticket lp-safe-ticket" data-reveal aria-label="Exemple d'indice de fiabilité">
            <div className="lp-ticket-top">
              <span>Exemple</span>
              <span className="lp-ticket-badge">🛡️ Très solide</span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
              <span className="rgauge top" style={{ width: 64, height: 64 }}>
                <svg viewBox="0 0 52 52" width={64} height={64} aria-hidden="true"><circle cx="26" cy="26" r="22" className="trk" /><circle cx="26" cy="26" r="22" className="val" strokeDasharray="114 138" transform="rotate(-90 26 26)" /></svg>
                <b className="num">83</b>
              </span>
              <b className="lp-ticket-match" style={{ margin: 0 }}>Équipe A – Équipe B</b>
            </div>
            <div className="lp-ticket-rows">
              <div><small>Données</small><b>✔</b></div>
              <div><small>Cohérence</small><b>✔</b></div>
              <div className="hl"><small>Marché solide</small><b>+1,5 but</b></div>
            </div>
            <p className="lp-ticket-simple">« Attaque, défense, forme et classement donnent tous l&apos;avantage à l&apos;équipe A. Point de vigilance : la forme récente de l&apos;équipe B tranche avec sa saison. »</p>
          </div>
        </div>
      </section>

      {/* 6b. Value bets detector */}
      <section className="lp-value" id="value-bets">
        <div className="lp-value-in">
          <div className="lp-value-txt">
            <span className="lp-kicker" data-reveal>Nouveau · Détecteur de value bets</span>
            <h2 className="lp-h2 left" data-reveal>
              Repère les cotes <em>trop généreuses.</em>
            </h2>
            <p className="lp-lead left" data-reveal>
              Un value bet, c&apos;est une cote plus haute qu&apos;elle ne devrait l&apos;être. Notre modèle donne 50 % de chances au PSG : la cote juste est 2,00. Si un bookmaker propose 2,40, il paie trop : +20 % de value. À long terme, c&apos;est la seule façon de gagner aux paris.
            </p>
            <ul className="lp-value-list" data-reveal>
              <li><b>💎 Value bets du jour</b> classés de la plus forte à la plus faible : 1X2, buts, les deux marquent, buteurs.</li>
              <li><b>💰 Mise conseillée</b> en % de ta bankroll, avec une méthode de Kelly prudente.</li>
              <li><b>📈 Bilan transparent</b> : chaque value bet publié est compté, les pertes aussi.</li>
              <li><b>🔔 Alerte</b> quand une grosse value apparaît sur un match que tu suis.</li>
            </ul>
            <div className="lp-value-cta" data-reveal>
              <Link className="btn primary" href="/value">💎 Voir les value bets du jour</Link>
              <span className="faint">Réservé aux abonnés</span>
            </div>
          </div>
          <div className="lp-ticket" data-reveal aria-label="Exemple de value bet">
            <div className="lp-ticket-top">
              <span>Exemple</span>
              <span className="lp-ticket-badge">🔥 Value +20 %</span>
            </div>
            <b className="lp-ticket-match">Victoire PSG</b>
            <div className="lp-ticket-rows">
              <div><small>Notre modèle</small><b>50 %</b></div>
              <div><small>Cote juste</small><b>2,00</b></div>
              <div className="hl"><small>Cote bookmaker</small><b>2,40</b></div>
            </div>
            <div className="lp-ticket-foot">
              <span>Mise conseillée</span>
              <b>2 % de ta bankroll</b>
            </div>
            <p className="lp-ticket-simple">Version simple : <b>Bonne cote 👍</b></p>
          </div>
        </div>
      </section>

      <Review category="Discipline" side="l" />

      {/* 7. What PredictFoot does on top */}
      <section className="lp-plus">
        <div className="lp-plus-head">
          <span className="lp-kicker" data-reveal>
            Et ce n&apos;est pas tout
          </span>
          <h2 className="lp-h2" data-reveal>
            Ce que PredictFoot <em>fait en plus.</em>
          </h2>
        </div>
        {MORE.map((m, i) => (
          <div className={`lp-row ${i % 2 ? "rev" : ""}`} key={m.img}>
            <div className="lp-row-txt" data-reveal>
              <span className="lp-kicker">{m.kicker}</span>
              <h3>{m.title}</h3>
              <p>{m.text}</p>
              <ul>
                {m.bullets.map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
              {m.href && (
                <Link className="btn primary lp-row-cta" href={m.href}>
                  Essayer le Scanner IA
                </Link>
              )}
            </div>
            <div className="lp-row-phone" data-reveal>
              <span className="lp-glow" aria-hidden="true" />
              <Phone shot={m.img} logos={logos} alt={m.title} className={i % 2 ? "tilt-l" : "tilt-r"} />
            </div>
          </div>
        ))}
      </section>

      <Review category="Expérience" side="r" />

      {/* 8. Data banner */}
      <section className="lp-data lp-stadium pitch">
        <span className="lp-chip" data-reveal>
          {replayed ? `${replayed} matchs rejoués par notre modèle` : "Forme · attaque · défense · face-à-face"}
        </span>
        <h2 className="lp-h2" data-reveal>
          3 000 simulations <em>par compétition</em>
        </h2>
        <p className="lp-lead" data-reveal>
          Chaque saison est rejouée des milliers de fois pour projeter le classement final, les qualifications et le vainqueur de chaque coupe.
        </p>
        <div className="lp-data-logos" data-reveal>
          {(marquee ?? FALLBACK_COMPS).slice(0, 6).map((c) => (
            <span key={c.id}>{c.emblemUrl ? <img src={c.emblemUrl} alt={c.name} loading="lazy" /> : <b>{c.short}</b>}</span>
          ))}
        </div>
      </section>

      {/* 9. CTA */}
      <section className="lp-cta">
        <div className="lp-cta-box" data-reveal>
          <h2 className="lp-h2">
            Ton prochain match, <em>analysé en 15 secondes.</em>
          </h2>
          <p className="lp-lead">Crée ton compte gratuitement, puis passe à l&apos;offre qui te convient quand tu veux.</p>
          <div className="lp-cta-btns">
            <Link className="btn primary" href="/app">
              Analyser un match
            </Link>
            <Link className="btn" href="/pricing">
              Voir les offres
            </Link>
          </div>
        </div>
      </section>

      {/* 10. FAQ */}
      <section className="lp-faq">
        <h2 className="lp-h2" data-reveal>
          Questions <em>fréquentes</em>
        </h2>
        <div className="lp-faq-list">
          {faq.map(([q, a], i) => (
            <div className={`lp-q ${open === i ? "open" : ""}`} key={q}>
              <button onClick={() => setOpen(open === i ? null : i)} aria-expanded={open === i}>
                <span className="lp-plus-ic" aria-hidden="true" />
                {q}
              </button>
              <div className="lp-a">
                <p>{a}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <footer className="lp-foot">
        <div className="lp-rg">
          <b>18+</b>
          <p>
            PredictFoot ne prend aucun pari. Jouer comporte des risques : endettement, isolement, dépendance. Un pronostic n&apos;est jamais une certitude : ne mise que ce que tu peux te permettre de perdre. <Link href="/legal/jeu-responsable">Jeu responsable</Link>
          </p>
        </div>
        <div className="lp-foot-row">
          <Link href="/" className="lp-brand sm">
            <Logo size={24} />
            <b>
              Predict<span>Foot</span>
            </b>
          </Link>
          <nav>
            <Link href="/pricing">Offres</Link>
            <Link href="/account#support">Support</Link>
            <Link href="/app">Ouvrir l&apos;app</Link>
          </nav>
          <small>© {new Date().getFullYear()} PredictFoot. Tous droits réservés.</small>
        </div>
        <LegalLinks className="lp-foot-legal" />
      </footer>
    </div>
  );
}

const FALLBACK_COMPS: Pick<Competition, "id" | "name" | "flag" | "short" | "emblemUrl">[] = [
  { id: "ucl", name: "Ligue des champions", flag: "🇪🇺", short: "UCL" },
  { id: "l1", name: "Ligue 1", flag: "🇫🇷", short: "L1" },
  { id: "pl", name: "Premier League", flag: "🏴", short: "PL" },
  { id: "ll", name: "La Liga", flag: "🇪🇸", short: "LL" },
  { id: "sa", name: "Serie A", flag: "🇮🇹", short: "SA" },
  { id: "bl", name: "Bundesliga", flag: "🇩🇪", short: "BL" },
  { id: "ppl", name: "Primeira Liga", flag: "🇵🇹", short: "PPL" },
  { id: "ded", name: "Eredivisie", flag: "🇳🇱", short: "DED" },
];
