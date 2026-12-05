import type { Metadata } from "next";
import { Landing } from "@/components/Landing";
import "./landing.css";

export const metadata: Metadata = {
  title: "PredictFoot · Prédis chaque match avant le coup d'envoi",
  description: "Analyses IA de football : probabilités, scénarios, buteurs, combinés suggérés, analyse de ton combiné et carnet de paris. Ligue des champions et grands championnats européens.",
  openGraph: {
    title: "PredictFoot · Prédis chaque match avant le coup d'envoi",
    description: "Analyses IA, statistiques avancées et scénarios de match.",
    images: ["/landing/probabilites.webp"],
  },
};

export default function Page() {
  return <Landing />;
}
