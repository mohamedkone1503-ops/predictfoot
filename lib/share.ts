// Sharing: a combo packed into a short link (for the share card and WhatsApp), and
// each user's referral code. Pure, used by the browser and the server alike.

export interface SharedLeg {
  l: string; // label, e.g. "Victoire PSG"
  m: string; // match, e.g. "PSG – Marseille"
  p: number; // chance of this leg alone, 0-100
}

export interface SharedCombo {
  k: "user" | "day"; // a user's own combo or a combo of the day
  legs: SharedLeg[];
  p: number; // chance that all legs win, 0-100 (one decimal)
  tier?: "reasonable" | "moderate" | "risky" | "very_risky";
  fair?: number;
}

const TIERS = ["reasonable", "moderate", "risky", "very_risky"];
const clip = (s: unknown, n: number) => String(s ?? "").replace(/[\u0000-\u001f]/g, " ").slice(0, n);
const pct = (x: unknown) => Math.min(100, Math.max(0, Math.round(Number(x) * 10) / 10 || 0));

const toB64 = (s: string) =>
  typeof Buffer !== "undefined" ? Buffer.from(s, "utf8").toString("base64") : btoa(String.fromCharCode(...new TextEncoder().encode(s)));
const fromB64 = (s: string) =>
  typeof Buffer !== "undefined" ? Buffer.from(s, "base64").toString("utf8") : new TextDecoder().decode(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)));

/** Keeps only what a card needs, with safe lengths: the link stays short and nothing odd gets drawn. */
export function cleanCombo(x: unknown): SharedCombo | null {
  const o = x as Partial<SharedCombo> | null;
  if (!o || !Array.isArray(o.legs) || !o.legs.length) return null;
  const legs = o.legs.slice(0, 12).map((g) => ({ l: clip(g?.l, 60), m: clip(g?.m, 60), p: pct(g?.p) })).filter((g) => g.l);
  if (!legs.length) return null;
  return {
    k: o.k === "day" ? "day" : "user",
    legs,
    p: pct(o.p),
    tier: TIERS.includes(o.tier as string) ? o.tier : undefined,
    fair: Number(o.fair) > 1 && Number(o.fair) < 1e6 ? Math.round(Number(o.fair) * 100) / 100 : undefined,
  };
}

export function encodeCombo(c: SharedCombo): string {
  return toB64(JSON.stringify(cleanCombo(c))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function decodeCombo(d: string | null | undefined): SharedCombo | null {
  if (!d || d.length > 6000 || !/^[A-Za-z0-9_-]+$/.test(d)) return null;
  try {
    return cleanCombo(JSON.parse(fromB64(d.replace(/-/g, "+").replace(/_/g, "/"))));
  } catch {
    return null;
  }
}

/* ---------- referral ---------- */

function fnv(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** A user's referral code: 6 characters, the same every time for the same email. */
export const refCode = (email: string) => {
  const e = email.trim().toLowerCase();
  return (fnv(e).toString(36) + fnv("pf:" + e).toString(36)).replace(/[^a-z0-9]/g, "").slice(0, 6).toUpperCase().padEnd(6, "X");
};
export const isRefCode = (x: unknown): x is string => typeof x === "string" && /^[A-Z0-9]{6}$/.test(x);
