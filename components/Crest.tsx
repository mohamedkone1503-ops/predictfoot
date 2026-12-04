/* eslint-disable @next/next/no-img-element */
import { hashStr } from "@/lib/engine";
import type { Competition, Team } from "@/lib/types";

const PAL = ["#1e40af", "#0f766e", "#b91c1c", "#7c3aed", "#c2410c", "#0e7490", "#15803d", "#a16207", "#be185d", "#334155", "#1d4ed8", "#9f1239", "#047857", "#6d28d9", "#b45309", "#0369a1"];
const SHIELD = "M20 2 37 8v14c0 11-7.5 18.5-17 22C10.5 40.5 3 33 3 22V8z";

export function initials(name: string) {
  return (
    name
      .replace(/^(FC|AS|SC|RC|AC|RS|IR|KAC|CODM|SSC|1\.)\s+/i, "")
      .split(/[\s\-.]+/)
      .filter((w) => w.length > 1 && !/^(de|del|la|le|of|the|da|do)$/i.test(w))
      .map((w) => w[0])
      .join("")
      .slice(0, 3)
      .toUpperCase() || name.slice(0, 2).toUpperCase()
  );
}

/** Real crest image when the data provider has one, otherwise an original generated shield. */
export function Crest({ team, size = 28 }: { team: Pick<Team, "id" | "name" | "crestUrl">; size?: number }) {
  if (team.crestUrl) return <img className="crest" data-crest={team.name} src={team.crestUrl} alt="" width={size} height={size} style={{ objectFit: "contain" }} loading="lazy" />;
  const h = hashStr(team.name);
  const c1 = PAL[h % PAL.length];
  const i2 = (h >> 5) % PAL.length;
  const c2 = PAL[i2 === h % PAL.length ? (h + 3) % PAL.length : i2];
  const style = (h >> 9) % 3;
  const ini = initials(team.name);
  const clip = `c${team.id}_${size}`.replace(/[^a-zA-Z0-9_-]/g, "");
  return (
    <svg className="crest" data-crest={team.name} width={size} height={size * 1.15} viewBox="0 0 40 46" aria-hidden="true">
      <defs>
        <clipPath id={clip}>
          <path d={SHIELD} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clip})`}>
        <rect width="40" height="46" fill={c1} />
        {style === 0 ? <path d="M20 2v44" stroke={c2} strokeWidth="9" /> : style === 1 ? <path d="M2 24h36" stroke={c2} strokeWidth="8" /> : <path d="M2 8 38 40" stroke={c2} strokeWidth="8" />}
      </g>
      <path d={SHIELD} fill="none" stroke="rgba(255,255,255,.55)" strokeWidth="1.6" />
      <text x="20" y="27" textAnchor="middle" style={{ fontFamily: "var(--font-display)" }} fontWeight="700" fontSize={ini.length > 2 ? 10 : 12.5} fill="#fff" stroke="rgba(0,0,0,.35)" strokeWidth=".6" paintOrder="stroke">
        {ini}
      </text>
    </svg>
  );
}

export function CompBadge({ comp, size = 34 }: { comp: Competition; size?: number }) {
  if (comp.emblemUrl) return <img className="crest" data-comp={comp.short} src={comp.emblemUrl} alt="" width={size} height={size} />;
  const col = PAL[hashStr(comp.name) % PAL.length];
  const ini = comp.short || comp.name.split(" ").map((w) => w[0]).join("").slice(0, 3);
  return (
    <svg className="crest" data-comp={comp.short} width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      <rect x="2" y="2" width="36" height="36" rx="10" fill={col} />
      <circle cx="20" cy="20" r="12" fill="none" stroke="rgba(255,255,255,.35)" strokeWidth="1.5" />
      <text x="20" y="24.5" textAnchor="middle" style={{ fontFamily: "var(--font-display)" }} fontWeight="700" fontSize={ini.length > 2 ? 10 : 12} fill="#fff">
        {ini}
      </text>
    </svg>
  );
}
