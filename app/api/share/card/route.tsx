import { ImageResponse } from "next/og";
import { decodeCombo } from "@/lib/share";
import { BALL_PATCHES, BALL_SEAMS } from "@/components/icons";

// The share card: an image of a combo, drawn on the server so it can travel on WhatsApp
// (as a picture, or as the preview of a shared link). Nothing but the combo is shown.

const TIER: Record<string, { fr: string; c: string }> = {
  reasonable: { fr: "Raisonnable", c: "#34d399" },
  moderate: { fr: "Modéré", c: "#38bdf8" },
  risky: { fr: "Risqué", c: "#fbbf24" },
  very_risky: { fr: "Très risqué", c: "#f87171" },
};

export async function GET(req: Request) {
  const u = new URL(req.url).searchParams;
  const c = decodeCombo(u.get("d"));
  const sq = u.get("s") === "sq";
  const W = sq ? 1080 : 1200;
  const H = sq ? 1080 : 630;
  if (!c) return new Response("Bad card", { status: 400 });
  const tier = c.tier ? TIER[c.tier] : null;
  const accent = tier?.c ?? "#38bdf8";
  const max = sq ? 7 : 5;
  const G = sq ? 260 : 190;
  const shown = c.legs.slice(0, max);
  const more = c.legs.length - shown.length;
  const pTxt = c.p < 0.1 ? "< 0,1" : c.p < 10 ? c.p.toFixed(1).replace(".", ",") : String(Math.round(c.p));
  return new ImageResponse(
    (
      <div style={{ width: W, height: H, display: "flex", flexDirection: "column", padding: sq ? 64 : 48, background: "linear-gradient(135deg,#050a17 0%,#0b1735 55%,#0a2a4a 100%)", color: "#e6edff", fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <svg width="56" height="56" viewBox="0 0 32 32">
            <rect x="1" y="1" width="30" height="30" rx="9" fill="#0b1735" stroke="#38bdf8" />
            <path d="M9 23V9h7.5a4.5 4.5 0 0 1 0 9H9" fill="none" stroke="#38bdf8" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="21.5" cy="21.5" r="3.2" fill="#3b82f6" />
            <path d={BALL_PATCHES} fill="#0b1735" />
            <path d={BALL_SEAMS} stroke="#0b1735" strokeWidth="0.19" />
          </svg>
          <div style={{ display: "flex", fontSize: 38, fontWeight: 700 }}>
            Predict<span style={{ color: "#38bdf8" }}>Foot</span>
          </div>
          <div style={{ display: "flex", marginLeft: "auto", fontSize: 24, color: "#94a3b8" }}>{c.k === "day" ? "Combiné du jour" : "Mon combiné analysé"}</div>
        </div>

        {sq ? (
          <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 36, marginTop: 56, marginBottom: 48 }}>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", width: G, height: G, borderRadius: 999, border: `${sq ? 14 : 11}px solid ${accent}`, boxShadow: `0 0 60px ${accent}66` }}>
              <div style={{ display: "flex", fontSize: sq ? 76 : 50, fontWeight: 700 }}>{pTxt}%</div>
              <div style={{ display: "flex", fontSize: sq ? 20 : 17, color: "#94a3b8" }}>tout passe</div>
            </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {tier && <div style={{ display: "flex", alignSelf: sq ? "flex-start" : "center", background: tier.c, color: "#06101f", fontSize: sq ? 30 : 24, fontWeight: 700, padding: "6px 20px", borderRadius: 999 }}>{tier.fr}</div>}
              <div style={{ display: "flex", fontSize: sq ? 28 : 21, color: "#cbd5e1" }}>{c.legs.length} pari{c.legs.length > 1 ? "s" : ""}{c.fair ? ` · cote juste ${c.fair.toFixed(2)}` : ""}</div>
              </div>
            </div>
          <div style={{ display: "flex", flexDirection: "column", gap: sq ? 10 : 8, flex: 1 }}>
            {shown.map((g, i) => (
              <div key={i} style={{ display: "flex", alignItems: "center", gap: 14, padding: sq ? "12px 18px" : "8px 14px", borderRadius: 12, background: "rgba(148,178,255,.08)", border: "1px solid rgba(148,178,255,.18)" }}>
                <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
                  <div style={{ display: "flex", fontSize: sq ? 26 : 21, fontWeight: 700 }}>{g.l}</div>
                  {g.m && <div style={{ display: "flex", fontSize: sq ? 20 : 15, color: "#94a3b8" }}>{g.m}</div>}
                </div>
                <div style={{ display: "flex", fontSize: sq ? 28 : 22, fontWeight: 700, color: "#7dd3fc" }}>{Math.round(g.p)}%</div>
              </div>
            ))}
            {more > 0 && <div style={{ display: "flex", fontSize: sq ? 22 : 17, color: "#94a3b8" }}>+ {more} autre{more > 1 ? "s" : ""} pari{more > 1 ? "s" : ""}</div>}
          </div>
          </div>
        ) : (
          <div style={{ display: "flex", gap: 36, marginTop: 28, flex: 1 }}>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 14, width: 300 }}>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", width: G, height: G, borderRadius: 999, border: `${sq ? 14 : 11}px solid ${accent}`, boxShadow: `0 0 60px ${accent}66` }}>
              <div style={{ display: "flex", fontSize: sq ? 76 : 50, fontWeight: 700 }}>{pTxt}%</div>
              <div style={{ display: "flex", fontSize: sq ? 20 : 17, color: "#94a3b8" }}>tout passe</div>
            </div>
              {tier && <div style={{ display: "flex", alignSelf: sq ? "flex-start" : "center", background: tier.c, color: "#06101f", fontSize: sq ? 30 : 24, fontWeight: 700, padding: "6px 20px", borderRadius: 999 }}>{tier.fr}</div>}
              <div style={{ display: "flex", fontSize: sq ? 28 : 21, color: "#cbd5e1" }}>{c.legs.length} pari{c.legs.length > 1 ? "s" : ""}{c.fair ? ` · cote juste ${c.fair.toFixed(2)}` : ""}</div>
            </div>
          <div style={{ display: "flex", flexDirection: "column", gap: sq ? 10 : 8, flex: 1 }}>
            {shown.map((g, i) => (
              <div key={i} style={{ display: "flex", alignItems: "center", gap: 14, padding: sq ? "12px 18px" : "8px 14px", borderRadius: 12, background: "rgba(148,178,255,.08)", border: "1px solid rgba(148,178,255,.18)" }}>
                <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
                  <div style={{ display: "flex", fontSize: sq ? 26 : 21, fontWeight: 700 }}>{g.l}</div>
                  {g.m && <div style={{ display: "flex", fontSize: sq ? 20 : 15, color: "#94a3b8" }}>{g.m}</div>}
                </div>
                <div style={{ display: "flex", fontSize: sq ? 28 : 22, fontWeight: 700, color: "#7dd3fc" }}>{Math.round(g.p)}%</div>
              </div>
            ))}
            {more > 0 && <div style={{ display: "flex", fontSize: sq ? 22 : 17, color: "#94a3b8" }}>+ {more} autre{more > 1 ? "s" : ""} pari{more > 1 ? "s" : ""}</div>}
          </div>
          </div>
        )}

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 22, color: "#94a3b8", marginTop: 16 }}>
          <div style={{ display: "flex" }}>Estimations du modèle, pas des certitudes. Joue avec modération.</div>
          <div style={{ display: "flex", color: "#38bdf8", fontWeight: 700 }}>Analyse le tien sur PredictFoot</div>
        </div>
      </div>
    ),
    { width: W, height: H, headers: { "Cache-Control": "public, max-age=86400, immutable" } },
  );
}
