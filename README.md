# PredictFoot

Analyse IA de matchs de football : probabilités 1N2, score probable, buts attendus, projections de compétitions et bilan public du modèle.

## Architecture

- **Next.js (App Router)** : pages `Matchs`, `Compétitions`, `Historique`, `Bilan du modèle`, `Offres`, `Compte`.
- **Routes `/api`** :
  - équipes : `teams/search`, `teams/[id]` ;
  - matchs : `fixtures/search`, `fixtures/week` ;
  - compétitions : `competitions/active`, `competitions/[id]/{standings|fixtures|teams|top-players|projection}` ;
  - analyse : `predict`, `analysis`, `chat` ;
  - suivi : `track`, `status`.
- **Moteur** (`lib/engine.ts`) :
  - modèle de Poisson (attaque × défense adverse × forme), rétréci vers une moyenne de la ligue ;
  - matrice de scores 0-8 ;
  - Monte-Carlo de 3 000 saisons ;
  - backtest *walk-forward* : chaque match est prédit avec les seuls matchs joués avant lui.
- **Données** (`lib/data`) :
  - `football-data.org` si `FOOTBALL_DATA_API_KEY` est défini ;
  - en plus, API-Football (coupes nationales, Ligue Europa, Ligue Conférence, Saudi Pro League, MLS) si `API_FOOTBALL_KEY` est aussi défini ;
  - sinon, des données de démonstration déterministes.
- **IA** (`lib/ai.ts`) : Claude rédige le résumé, le scénario et les scénarios alternatifs (sortie structurée), et répond dans le chat du match (en streaming).
  - Claude n'utilise que les chiffres calculés par notre modèle.
  - Sans `ANTHROPIC_API_KEY`, les textes viennent de modèles rédigés à l'avance.

## Scanner IA (`/combo/scan`)

Photo, image(s) importée(s) (jusqu'à 4 captures d'un même coupon, lues ensemble sans doublons) ou combiné saisi → lecture → **vérification par l'utilisateur** → analyse. Services séparés dans `lib/scan/` :

| Étape | Fichier | Rôle |
| --- | --- | --- |
| Reconnaissance du ticket | `reader.ts`, `coupon.ts` | Claude (vision) transcrit le coupon en JSON ; rien n'est complété ni calculé, les valeurs illisibles restent `null`. |
| Identification des matchs | `identify.ts` | Recherche des équipes et du prochain match dans football-data / API-Football ; statut `ok`, `à confirmer` ou `à corriger`. |
| Moteur statistique | `stats.ts` + `lib/engine.ts` | Bilans réels du pari sur les 10 derniers matchs, domicile/extérieur, face-à-face ; probabilités du modèle de Poisson. |
| Évaluation des risques | `risk.ts` | Règles fixes et documentées (seuils 65 % / 45 %, données fragiles, signaux contradictoires, combiné 50 % / 25 %). |
| Recommandations | `recommend.ts` | Alternatives plus sûres **vérifiées sur des matchs réels**, versions prudente / équilibrée / audacieuse. |
| Agent IA | `agent.ts` | Claude rédige le verdict à partir des seuls chiffres calculés (modèle de secours sans IA). |

Probabilité du combiné : les paris d'un même match sont calculés ensemble sur la grille des scores (corrélation), les matchs différents se multiplient. Si une sélection n'est pas analysable, le chiffre affiché est un plafond et le risque devient « données insuffisantes ». Sécurité : formats JPG/PNG/WEBP vérifiés sur les octets, image réduite dans le navigateur (≤ 2000 px), 4 Mo max côté serveur pour toutes les captures, lecture mise en cache par empreinte, abonnés uniquement, une analyse du quota du jour par coupon, limite de débit par utilisateur.

## Lancer en local

```bash
npm install
cp .env.example .env.local   # facultatif : ajoute tes clés
npm run dev                  # http://localhost:3000
npm test                     # tests du moteur et du connecteur de données
```

## À venir

- Connexion sécurisée avec Supabase : email, Google, historique et quotas côté serveur. Aujourd'hui, le compte est local au navigateur.
- Paiements Stripe, en mode test d'abord. Aujourd'hui, le paiement est simulé.
