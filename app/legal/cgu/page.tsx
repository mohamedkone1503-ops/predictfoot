import type { Metadata } from "next";
import Link from "next/link";
import { F, LEGAL, LegalPage, Mail } from "@/components/Legal";

export const metadata: Metadata = { title: "Conditions d'utilisation et de vente · PredictFoot" };

export default function Cgu() {
  return (
    <LegalPage title="Conditions d'utilisation et de vente">
      <p>
        Ces conditions encadrent l&apos;utilisation de PredictFoot (site, application installable et services associés) et
        l&apos;achat des abonnements. En créant un compte ou en utilisant le service, tu les acceptes.
      </p>

      <h2>1. Qui sommes-nous</h2>
      <p>
        PredictFoot est édité par <F v={LEGAL.company} label="nom de la société" />, <F v={LEGAL.address} label="adresse" />.
        Contact : <Mail />. Plus de détails dans les <Link href="/legal/mentions-legales">mentions légales</Link>.
      </p>

      <h2>2. Ce que fait PredictFoot (et ce qu&apos;il ne fait pas)</h2>
      <ul>
        <li>
          PredictFoot fournit des <b>analyses statistiques et des pronostics</b> sur des matchs de football : probabilités,
          scores probables, indices de fiabilité, value bets, combinés suggérés, textes générés par intelligence artificielle.
        </li>
        <li>
          <b>PredictFoot n&apos;est pas un opérateur de paris.</b> Nous ne prenons aucun pari, ne recevons aucune mise et ne
          versons aucun gain. Si tu paries, tu le fais auprès d&apos;un opérateur agréé de ton choix, sous ta seule responsabilité.
        </li>
        <li>
          <b>Aucune garantie de résultat.</b> Le football reste imprévisible : un pronostic, même « très sûr », peut être faux.
          Nos contenus sont informatifs et ne constituent pas un conseil financier ou de pari.
        </li>
        <li>
          Les données de matchs et de cotes viennent de fournisseurs tiers. Elles peuvent être incomplètes, en retard ou
          erronées. Les textes d&apos;IA peuvent contenir des erreurs.
        </li>
      </ul>

      <h2>3. Conditions d&apos;accès</h2>
      <ul>
        <li>Tu dois avoir <b>au moins 18 ans</b> (ou l&apos;âge de la majorité dans ton pays s&apos;il est plus élevé).</li>
        <li>
          Tu dois respecter les lois de ton pays, notamment sur les jeux d&apos;argent. Si les paris sportifs y sont interdits,
          tu ne dois pas utiliser PredictFoot pour parier.
        </li>
        <li>Tu fournis des informations exactes et tu gardes ton mot de passe secret. Un compte est personnel.</li>
      </ul>

      <h2>4. Offres et abonnements</h2>
      <ul>
        <li>
          Une partie du service est gratuite. Les fonctions avancées (analyses complètes, « Les plus sûrs », value bets,
          scanner, assistant…) sont réservées aux abonnés, selon les offres décrites sur la page{" "}
          <Link href="/pricing">Offres</Link>.
        </li>
        <li>
          Les prix sont affichés toutes taxes comprises, dans la devise indiquée (FCFA pour l&apos;Afrique de l&apos;Ouest). Le
          mensuel est à <b>12 000 FCFA par mois</b>, ou <b>10 000 FCFA</b> avec le lien ou le code d&apos;un partenaire
          PredictFoot ; l&apos;annuel est à <b>75 000 FCFA pour 12 mois</b>. Des offres spéciales limitées dans le temps peuvent
          être proposées. Le prix applicable est celui affiché au moment de l&apos;achat.
        </li>
        <li>
          Les offres « illimitées » restent soumises à un usage raisonnable (par exemple un nombre maximal d&apos;analyses IA
          ou de messages par jour) afin de protéger le service contre les abus.
        </li>
      </ul>

      <h2>5. Paiement</h2>
      <p>
        <b>Le paiement en ligne n&apos;est pas encore ouvert.</b> Il sera proposé par Mobile Money (par exemple Orange Money,
        Wave, MTN MoMo, Moov Money selon les pays) et/ou par carte bancaire, via un prestataire de paiement. PredictFoot ne
        conserve jamais ton code Mobile Money ni tes numéros de carte. Les moyens de paiement disponibles seront indiqués au
        moment de l&apos;achat.
      </p>

      <h2>6. Durée, renouvellement et résiliation</h2>
      <ul>
        <li>Un abonnement mensuel démarre au paiement et dure un mois ; l&apos;annuel dure douze mois.</li>
        <li>
          S&apos;il est renouvelable, il se renouvelle pour la même durée à chaque échéance, sauf résiliation. Avec Mobile Money, le
          renouvellement peut demander une nouvelle validation de ta part : sans paiement, l&apos;accès abonné s&apos;arrête à la
          fin de la période payée.
        </li>
        <li>
          Tu peux résilier <b>à tout moment</b> en écrivant à <Mail /> (et, une fois le paiement ouvert, depuis ton espace Compte). La résiliation prend effet à la fin
          de la période déjà payée ; tu gardes l&apos;accès jusque-là.
        </li>
        <li>
          Les sommes versées pour une période commencée ne sont pas remboursées, sauf en cas de problème technique de notre
          fait empêchant l&apos;accès au service, ou si la loi de ton pays l&apos;impose.
        </li>
        <li>
          Nous pouvons suspendre ou fermer un compte en cas de fraude, de revente d&apos;accès, d&apos;utilisation automatisée
          (robots, extraction massive) ou de non-respect de ces conditions.
        </li>
      </ul>

      <h2>7. Droit de rétractation</h2>
      <p>
        Si la loi de ton pays prévoit un droit de rétractation pour les achats en ligne, il s&apos;applique. En demandant
        l&apos;accès immédiat aux contenus abonnés, tu acceptes que le service commence tout de suite, ce qui peut, selon la loi
        applicable, mettre fin à ce droit. <F v={null} label="règles exactes à vérifier selon le pays d'exploitation" />
      </p>

      <h2>8. Utilisation correcte</h2>
      <p>
        Les contenus de PredictFoot (analyses, textes, design, logo) sont protégés. Tu peux les partager pour un usage
        personnel (par exemple avec le bouton de partage), mais pas les revendre, ni les publier en masse, ni les copier
        automatiquement.
      </p>

      <h2>9. Responsabilité</h2>
      <p>
        PredictFoot n&apos;est pas responsable des pertes liées à des paris, quels qu&apos;ils soient, ni des décisions prises à
        partir de ses contenus. Nous faisons de notre mieux pour que le service fonctionne, sans pouvoir garantir qu&apos;il soit
        disponible en permanence ni sans erreur.
      </p>

      <h2>10. Données personnelles</h2>
      <p>
        Le traitement de tes données est décrit dans la <Link href="/legal/confidentialite">politique de confidentialité</Link>.
      </p>

      <h2>11. Modifications</h2>
      <p>
        Nous pouvons modifier ces conditions. En cas de changement important, nous te prévenons dans l&apos;application ou par
        e-mail avant son entrée en vigueur. Les prix d&apos;un abonnement en cours ne changent pas avant sa prochaine échéance.
      </p>

      <h2>12. Litiges</h2>
      <p>
        En cas de problème, écris d&apos;abord à <Mail /> : nous cherchons une solution amiable. À défaut, le droit applicable est
        celui de <F v={LEGAL.country} label="pays d'établissement" /> et les tribunaux compétents sont ceux de{" "}
        <F v={LEGAL.court} label="ville du tribunal" />, sous réserve des règles protégeant les consommateurs dans leur pays.
      </p>
    </LegalPage>
  );
}
