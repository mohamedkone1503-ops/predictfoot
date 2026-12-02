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
