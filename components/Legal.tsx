import Link from "next/link";
import type { ReactNode } from "react";

/**
 * Legal pages (terms, privacy, legal notice, responsible gambling).
 * Company details are still unknown: every `null` below is shown on the page as a visible
 * "à compléter" marker instead of an invented value. Fill them in here once known.
 */
export const LEGAL = {
  company: "Altuis Studio" as string | null, // nom de la société ou de l'entrepreneur individuel
  legalForm: null as string | null, // forme juridique et capital (SARL, SAS, entreprise individuelle…)
  address: null as string | null, // adresse du siège
  registration: null as string | null, // n° RCCM et n° de compte contribuable / NINEA
  director: null as string | null, // directeur de la publication
  country: null as string | null, // pays d'établissement (Côte d'Ivoire ? Sénégal ?)
  court: null as string | null, // tribunal compétent (ville)
  email: "support@predictfoot.app", // provisoire : vérifier qu'il reçoit bien les e-mails
  updated: "19 décembre 2026",
};

export const LEGAL_LINKS: [string, string][] = [
  ["/legal/cgu", "Conditions d'utilisation et de vente"],
  ["/legal/confidentialite", "Confidentialité"],
  ["/legal/mentions-legales", "Mentions légales"],
  ["/legal/jeu-responsable", "Jeu responsable (18+)"],
];

/** A value from LEGAL, or a visible marker when it is still unknown. */
export function F({ v, label }: { v: string | null; label: string }) {
  return v ? <>{v}</> : <mark className="legal-todo">[À compléter : {label}]</mark>;
}

export const Mail = () => <a href={`mailto:${LEGAL.email}`}>{LEGAL.email}</a>;

export function LegalPage({ title, intro, children }: { title: string; intro?: ReactNode; children: ReactNode }) {
  return (
    <div className="col legal">
      <header className="page-head">
        <h1>{title}</h1>
        <p>Dernière mise à jour : {LEGAL.updated}</p>
      </header>
      <nav className="legal-nav" aria-label="Pages légales">
        {LEGAL_LINKS.map(([href, label]) => (
          <Link key={href} href={href}>{label}</Link>
        ))}
      </nav>
      <div className="legal-warn">
        <b>⚠️ PredictFoot ne prend aucun pari.</b> Nos pronostics sont des estimations statistiques, sans aucune garantie de résultat.
        Service réservé aux personnes de 18 ans et plus.
      </div>
      <article className="card legal-body">
        {intro}
        {children}
      </article>
      <p className="faint legal-foot">
        Ce document est un modèle rédigé pour informer les utilisateurs. Il ne constitue pas un avis juridique et doit être relu
        par un professionnel du droit du pays où PredictFoot est exploité.
      </p>
      <p className="faint legal-foot">PredictFoot est une marque et un service d&apos;{LEGAL.company}.</p>
    </div>
  );
}

/** Small row of legal links for footers. */
export function LegalLinks({ className }: { className?: string }) {
  return (
    <nav className={className ?? "legal-links"} aria-label="Pages légales">
      {LEGAL_LINKS.map(([href, label]) => (
        <Link key={href} href={href}>{label}</Link>
      ))}
    </nav>
  );
}
