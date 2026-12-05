import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, Mail } from "@/components/Legal";

export const metadata: Metadata = { title: "Avertissement et jeu responsable · PredictFoot" };

export default function JeuResponsable() {
  return (
    <LegalPage title="Avertissement et jeu responsable">
      <h2>PredictFoot ne prend aucun pari</h2>
      <p>
        PredictFoot est un outil d&apos;analyse. Nous ne sommes pas un bookmaker : nous ne prenons pas de paris, ne recevons pas
        d&apos;argent pour des mises et ne versons pas de gains. Les cotes affichées viennent de fournisseurs tiers, à titre
        indicatif.
      </p>

      <h2>Aucun pronostic n&apos;est garanti</h2>
      <ul>
        <li>Nos probabilités sont des estimations calculées à partir de statistiques. Elles se trompent régulièrement.</li>
        <li>
          Un indice « très sûr », un value bet ou un combiné suggéré n&apos;est <b>jamais</b> une certitude. Les combinés
          multiplient le risque de perdre.
        </li>
        <li>Les résultats passés du modèle ne garantissent pas ses résultats futurs.</li>
        <li>Personne ne peut garantir des gains réguliers aux paris sportifs. Méfie-toi de ceux qui le promettent.</li>
      </ul>

      <h2>Réservé aux 18 ans et plus</h2>
      <p>
        Les paris d&apos;argent sont interdits aux mineurs. PredictFoot est réservé aux personnes majeures. Respecte aussi la loi
        de ton pays et ne parie qu&apos;auprès d&apos;opérateurs autorisés.
      </p>

      <h2>Jouer de façon responsable</h2>
      <ul>
        <li>Ne mise que de l&apos;argent que tu peux te permettre de perdre. Jamais l&apos;argent du loyer, de la nourriture ou de l&apos;école.</li>
        <li>Fixe-toi un budget par mois et tiens-le : le <Link href="/carnet">carnet de paris</Link> t&apos;aide à le suivre et te prévient avant la limite.</li>
        <li>N&apos;essaie pas de « te refaire » après une perte en misant plus.</li>
        <li>N&apos;emprunte jamais d&apos;argent pour parier.</li>
        <li>Fais des pauses, et parle à un proche si le jeu prend trop de place.</li>
      </ul>

      <h2>Signes qui doivent t&apos;alerter</h2>
      <p>
        Tu mises plus que prévu, tu caches tes paris, tu t&apos;endettes, tu penses au jeu en permanence ou il crée des tensions
        avec ta famille ? Arrête et demande de l&apos;aide : à un proche, à un médecin ou à un service d&apos;aide aux joueurs.
        Ton opérateur de paris doit aussi te permettre de fixer des limites ou de t&apos;exclure. Tu peux nous écrire à <Mail />{" "}
        pour que nous fermions ton compte PredictFoot.
      </p>
    </LegalPage>
  );
}
