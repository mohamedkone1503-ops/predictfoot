import type { ReactElement } from "react";

const s = { fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;
export const Icon: Record<string, (p?: { size?: number }) => ReactElement> = {
  chart: ({ size = 18 } = {}) => (<svg width={size} height={size} viewBox="0 0 24 24" {...s}><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></svg>),
  cup: ({ size = 18 } = {}) => (<svg width={size} height={size} viewBox="0 0 24 24" {...s}><path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H5a3 3 0 0 0 3 5M16 6h3a3 3 0 0 1-3 5M12 13v4M8 20h8" /></svg>),
  hist: ({ size = 18 } = {}) => (<svg width={size} height={size} viewBox="0 0 24 24" {...s}><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5M12 7v5l3 2" /></svg>),
  card: ({ size = 18 } = {}) => (<svg width={size} height={size} viewBox="0 0 24 24" {...s}><rect x="2" y="5" width="20" height="14" rx="2" /><path d="M2 10h20" /></svg>),
  user: ({ size = 18 } = {}) => (<svg width={size} height={size} viewBox="0 0 24 24" {...s}><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></svg>),
  out: ({ size = 18 } = {}) => (<svg width={size} height={size} viewBox="0 0 24 24" {...s}><path d="M15 4h4v16h-4M10 17l5-5-5-5M15 12H3" /></svg>),
  mail: ({ size = 16 } = {}) => (<svg width={size} height={size} viewBox="0 0 24 24" {...s}><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></svg>),
  globe: ({ size = 16 } = {}) => (<svg width={size} height={size} viewBox="0 0 24 24" {...s}><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" /></svg>),
  search: ({ size = 16 } = {}) => (<svg width={size} height={size} viewBox="0 0 24 24" {...s}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>),
  lock: ({ size = 28 } = {}) => (<svg width={size} height={size} viewBox="0 0 24 24" {...s}><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>),
  check: ({ size = 18 } = {}) => (<svg width={size} height={size} viewBox="0 0 24 24" {...s}><path d="M12 3 4 6v6c0 5 3.4 8.3 8 9 4.6-.7 8-4 8-9V6z" /><path d="m8.5 12 2.5 2.5 4.5-5" /></svg>),
  star: ({ size = 18 } = {}) => (<svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor"><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z" /></svg>),
  copy: ({ size = 16 } = {}) => (<svg width={size} height={size} viewBox="0 0 24 24" {...s}><rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15V5a2 2 0 0 1 2-2h10" /></svg>),
  chat: ({ size = 18 } = {}) => (<svg width={size} height={size} viewBox="0 0 24 24" {...s}><path d="M21 12a8 8 0 0 1-11.5 7.2L4 21l1.8-5.3A8 8 0 1 1 21 12z" /></svg>),
  spark: ({ size = 18 } = {}) => (<svg width={size} height={size} viewBox="0 0 24 24" {...s}><path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6" /></svg>),
  combo: ({ size = 18 } = {}) => (<svg width={size} height={size} viewBox="0 0 24 24" {...s}><path d="M4 6h10M4 12h16M4 18h12" /><circle cx="18" cy="6" r="2" /><circle cx="20" cy="18" r="2" /></svg>),
  book: ({ size = 18 } = {}) => (<svg width={size} height={size} viewBox="0 0 24 24" {...s}><path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z" /><path d="M5 17a3 3 0 0 1 3-3h11M9 8h6" /></svg>),
  leaf: ({ size = 16 } = {}) => (<svg width={size} height={size} viewBox="0 0 24 24" {...s}><path d="M5 19c9 0 14-5 14-14C10 5 5 10 5 19zM5 19l7-7" /></svg>),
  phone: ({ size = 16 } = {}) => (<svg width={size} height={size} viewBox="0 0 24 24" {...s}><rect x="7" y="2" width="10" height="20" rx="2" /><path d="M11 18h2" /></svg>),
  menu: ({ size = 20 } = {}) => (<svg width={size} height={size} viewBox="0 0 24 24" {...s}><path d="M4 7h16M4 12h16M4 17h16" /></svg>),
};

export function Logo({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect x="1" y="1" width="30" height="30" rx="9" fill="#0b1735" stroke="rgba(56,189,248,.5)" />
      <path d="M9 23V9h7.5a4.5 4.5 0 0 1 0 9H9" fill="none" stroke="#38bdf8" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="21.5" cy="21.5" r="3.2" fill="#3b82f6" />
    </svg>
  );
}
