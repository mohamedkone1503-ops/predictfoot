import type { Metadata } from "next";
import Link from "next/link";
import { F, LEGAL, LegalPage, Mail } from "@/components/Legal";

export const metadata: Metadata = { title: "Mentions légales · PredictFoot" };

export default function MentionsLegales() {
  return (
    <LegalPage title="Mentions légales">
      <h2>Éditeur du site</h2>
      <p>
        Le site et l&apos;application PredictFoot sont la propriété de {LEGAL.company}, qui les édite et les exploite.
      </p>
      <ul>
        <li>Nom ou raison sociale : <F v={LEGAL.company} label="nom de la société" /></li>
        <li>Forme juridique et capital : <F v={LEGAL.legalForm} label="forme juridique et capital" /></li>
        <li>Siège : <F v={LEGAL.address} label="adresse complète" /></li>
        <li>Pays : <F v={LEGAL.country} label="pays d'établissement" /></li>
        <li>Immatriculation : <F v={LEGAL.registration} label="n° RCCM et n° contribuable / NINEA" /></li>
        <li>Directeur de la publication : <F v={LEGAL.director} label="nom du responsable" /></li>
        <li>Contact : <Mail /></li>
      </ul>

      <h2>Hébergement</h2>
      <ul>
        <li>Site et application : Vercel Inc., 440 N Barranca Ave #4133, Covina, CA 91723, États-Unis — vercel.com</li>
        <li>Base de données et comptes : Supabase Inc., 970 Toa Payoh North #07-04, Singapour 318992 — supabase.com</li>
      </ul>

      <h2>Activité</h2>
      <p>
        PredictFoot publie des analyses statistiques et des pronostics sur le football. PredictFoot n&apos;est pas un opérateur
        de jeux d&apos;argent : il ne prend aucun pari, ne reçoit aucune mise et ne verse aucun gain. Les pronostics sont fournis
        sans garantie. Service réservé aux 18 ans et plus.
      </p>

      <h2>Propriété intellectuelle</h2>
      <p>
        Le nom PredictFoot, son logo, ses textes, son design et son code appartiennent à {LEGAL.company} et sont protégés. Toute reproduction sans autorisation est
        interdite, sauf le partage personnel prévu dans l&apos;application. Les noms et logos des clubs et compétitions
        appartiennent à leurs titulaires et ne sont utilisés que pour identifier les matchs. Les données de matchs proviennent de
        fournisseurs tiers (football-data.org, API-Football).
      </p>

      <h2>Données personnelles</h2>
      <p>
        Voir la <Link href="/legal/confidentialite">politique de confidentialité</Link>. Les conditions du service sont dans les{" "}
        <Link href="/legal/cgu">conditions d&apos;utilisation et de vente</Link>.
      </p>
    </LegalPage>
  );
}
