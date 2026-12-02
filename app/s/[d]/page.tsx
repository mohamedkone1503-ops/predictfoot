import type { Metadata } from "next";
import Link from "next/link";
import { decodeCombo } from "@/lib/share";

// A shared combo: the link people send on WhatsApp. Its preview is the share card;
// the page shows the combo and invites the visitor to analyse their own.

type Props = { params: Promise<{ d: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { d } = await params;
  const c = decodeCombo(d);
  if (!c) return { title: "PredictFoot" };
  const title = `Combiné de ${c.legs.length} pari${c.legs.length > 1 ? "s" : ""} : ${c.p < 10 ? c.p.toFixed(1) : Math.round(c.p)} % de chances · PredictFoot`;
  const image = `/api/share/card?d=${d}`;
  return {
    title,
    description: "Analyse IA de ce combiné sur PredictFoot. Analyse le tien gratuitement.",
    openGraph: { title, images: [{ url: image, width: 1200, height: 630 }] },
    twitter: { card: "summary_large_image", title, images: [image] },
  };
}

export default async function Shared({ params }: Props) {
  const { d } = await params;
  const c = decodeCombo(d);
  if (!c) {
    return (
      <div className="col">
        <div className="card empty"><p>Ce lien de combiné n&apos;est pas valide.</p><Link className="btn primary" href="/combo">Analyser un combiné</Link></div>
      </div>
    );
  }
  return (
    <div className="col">
      <header className="page-head">
        <h1>{c.k === "day" ? "Un combiné du jour PredictFoot" : "Un combiné analysé par PredictFoot"}</h1>
        <p>On t&apos;a partagé ce combiné. Analyse le tien : l&apos;IA te donne la vraie chance, une note de risque et une version plus sûre.</p>
      </header>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="share-card" src={`/api/share/card?d=${d}`} alt={`Combiné de ${c.legs.length} paris, ${c.p} % de chances`} width={1200} height={630} />
      <div className="row" style={{ justifyContent: "center", gap: 10, flexWrap: "wrap" }}>
        <Link className="btn primary" href="/combo">✨ Analyser mon combiné</Link>
        <Link className="btn" href="/app">Voir les matchs du jour</Link>
      </div>
    </div>
  );
}
