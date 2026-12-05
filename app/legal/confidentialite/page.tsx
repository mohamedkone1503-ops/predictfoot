import type { Metadata } from "next";
import Link from "next/link";
import { F, LEGAL, LegalPage, Mail } from "@/components/Legal";

export const metadata: Metadata = { title: "Politique de confidentialité · PredictFoot" };

export default function Confidentialite() {
  return (
    <LegalPage title="Politique de confidentialité">
      <p>
        Cette page explique simplement quelles données PredictFoot collecte, pourquoi, avec qui elles sont partagées et
        comment tu peux exercer tes droits. Nous ne vendons pas tes données et nous n&apos;affichons pas de publicité ciblée.
      </p>

      <h2>1. Responsable du traitement</h2>
      <p>
        <F v={LEGAL.company} label="nom de la société" />, <F v={LEGAL.address} label="adresse" />. Contact pour toute
        question sur tes données : <Mail />.
      </p>

      <h2>2. Les données que nous collectons</h2>
      <ul>
        <li>
          <b>Compte</b> : adresse e-mail, nom ou pseudo, mot de passe (stocké chiffré, jamais lisible par nous), date
          d&apos;inscription. Si tu te connectes avec Google, nous recevons ton e-mail et ton nom depuis Google.
        </li>
        <li>
          <b>Abonnement et usage</b> : offre choisie, nombre d&apos;analyses et de messages à l&apos;assistant utilisés dans la
          journée, matchs débloqués. Plus tard, les références de paiement transmises par le prestataire (jamais ton code
          Mobile Money ni ton numéro de carte complet).
        </li>
        <li>
          <b>Historique</b> : les matchs que tu as analysés et les pronostics affichés, pour te montrer ton historique et les
          résultats.
        </li>
        <li>
          <b>Carnet de paris</b> (si tu l&apos;utilises) : les paris que tu notes toi-même (libellé, mise, cote, bookmaker,
          résultat) et ton budget mensuel.
        </li>
        <li>
          <b>Notifications push</b> (si tu les actives) : l&apos;adresse technique d&apos;abonnement fournie par ton navigateur, ta
          langue et tes réglages (rappels avant match, résultats, nombre maximal par jour).
        </li>
        <li><b>Parrainage et partenaires</b> : le code de la personne qui t&apos;a invité ou du partenaire dont tu as suivi le lien (gardé 30 jours dans un cookie puis lié à ton compte), et tes paiements (offre, montant, moyen, date), pour attribuer les commissions.</li>
        <li>
          <b>Contenus envoyés à l&apos;IA</b> : tes questions à l&apos;assistant et les captures de coupons que tu scannes sont
          envoyées au fournisseur d&apos;IA pour produire la réponse. Nous ne conservons pas les images des coupons.
        </li>
        <li>
          <b>Données techniques</b> : adresse IP, type d&apos;appareil et de navigateur, journaux d&apos;erreurs, conservés
          brièvement par notre hébergeur pour la sécurité et le bon fonctionnement. Nous comptons aussi l&apos;activité globale
          du service (par exemple le nombre d&apos;analyses par jour), sans lien avec ton identité.
        </li>
      </ul>

      <h2>3. Pourquoi nous les utilisons</h2>
      <ul>
        <li>Faire fonctionner ton compte, ton abonnement et les fonctions que tu utilises (exécution du contrat).</li>
        <li>T&apos;envoyer les notifications que tu as activées et les e-mails liés au compte (code de connexion, sécurité).</li>
        <li>Protéger le service contre la fraude et les abus, et respecter nos obligations légales.</li>
        <li>Améliorer PredictFoot à partir de statistiques globales.</li>
      </ul>

      <h2>4. Avec qui elles sont partagées</h2>
      <p>Uniquement avec les prestataires nécessaires au service, qui les traitent pour notre compte :</p>
      <ul>
        <li><b>Supabase</b> : base de données et gestion des comptes.</li>
        <li><b>Vercel</b> : hébergement du site et de l&apos;application.</li>
        <li><b>Anthropic</b> : génération des textes d&apos;IA, de l&apos;assistant et lecture des coupons scannés.</li>
        <li><b>Google</b> : uniquement si tu choisis « Continuer avec Google ».</li>
        <li>
          <b>Services de notification</b> de ton navigateur (Google, Apple, Mozilla…) : uniquement si tu actives les
          notifications.
        </li>
        <li><b>Prestataire de paiement</b> (Mobile Money, carte) : quand le paiement en ligne sera ouvert.</li>
      </ul>
      <p>
        Les fournisseurs de données de football ne reçoivent aucune donnée personnelle. Certains prestataires sont situés
        hors de ton pays (notamment aux États-Unis ou en Europe) : les données peuvent donc y être transférées, avec les
        garanties prévues par leurs contrats. <F v={null} label="formalités de transfert à vérifier auprès de l'autorité de protection des données du pays" />
      </p>

      <h2>5. Combien de temps</h2>
      <ul>
        <li>Données du compte, historique, carnet de paris : tant que ton compte existe.</li>
        <li>Après suppression du compte : effacement sous 30 jours, sauf ce que la loi nous oblige à garder (par exemple les justificatifs de paiement).</li>
        <li>Abonnements aux notifications : supprimés dès que tu les désactives ou que ton navigateur les invalide.</li>
        <li>Journaux techniques : quelques semaines au maximum, selon l&apos;hébergeur.</li>
      </ul>

      <h2>6. Stockage sur ton appareil</h2>
      <p>
        PredictFoot n&apos;utilise pas de cookies publicitaires ni de traceurs tiers. Nous utilisons seulement des cookies de
        connexion (pour rester connecté), un cookie qui retient pendant 30 jours le code du partenaire dont tu as suivi le
        lien, et le stockage local de ton navigateur pour tes préférences : langue, mode léger,
        bankroll, code de parrainage reçu, installation de l&apos;application.
      </p>

      <h2>7. Tes droits</h2>
      <p>
        Tu peux à tout moment demander à <b>accéder</b> à tes données, les <b>corriger</b>, les <b>supprimer</b> (y compris
        ton compte), t&apos;opposer à un traitement ou en limiter l&apos;usage. Écris à <Mail /> depuis l&apos;adresse de ton
        compte ; nous répondons sous 30 jours. Tu peux désactiver les notifications à tout moment dans ton compte ou dans les
        réglages du navigateur.
      </p>
      <p>
        Si tu estimes que tes droits ne sont pas respectés, tu peux saisir l&apos;autorité de protection des données de ton
        pays : par exemple l&apos;ARTCI en Côte d&apos;Ivoire ou la CDP (Commission de protection des données personnelles) au
        Sénégal.
      </p>

      <h2>8. Mineurs</h2>
      <p>
        PredictFoot est réservé aux personnes de 18 ans et plus. Si nous apprenons qu&apos;un compte appartient à un mineur, nous
        le supprimons.
      </p>

      <h2>9. Sécurité</h2>
      <p>
        Connexions chiffrées (HTTPS), mots de passe chiffrés, accès aux données limité à chaque utilisateur pour ses propres
        données. Aucun système n&apos;est infaillible : en cas de fuite affectant tes données, nous t&apos;informerons.
      </p>

      <h2>10. Changements</h2>
      <p>
        Nous mettrons cette page à jour si nos pratiques changent, et te préviendrons en cas de changement important. Voir
        aussi les <Link href="/legal/cgu">conditions d&apos;utilisation</Link>.
      </p>
    </LegalPage>
  );
}
