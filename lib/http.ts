import { NextResponse } from "next/server";
import { isLocale, type Locale } from "./locale";

export const json = (data: unknown, init?: number) => NextResponse.json(data, { status: init ?? 200 });
/**
 * Same answer for every visitor (nothing tied to an account): Vercel's edge keeps it
 * `seconds` and serves it from the closest server, refreshing it in the background.
 */
export const publicJson = (data: unknown, seconds: number) =>
  NextResponse.json(data, { headers: { "Cache-Control": `public, s-maxage=${seconds}, stale-while-revalidate=${seconds * 12}` } });
export const bad = (msg: string, status = 400) => NextResponse.json({ error: msg }, { status });
export const localeOf = (x: unknown): Locale => (isLocale(x) ? x : "fr");
export const compLabel = (c: { name: string; nameEn?: string } | null | undefined, locale: Locale) =>
  c ? (locale !== "fr" && c.nameEn ? c.nameEn : c.name) : null;

export async function guard<T>(fn: () => Promise<T>) {
  try {
    return await fn();
  } catch (err) {
    console.error(err);
    return bad("Données indisponibles pour le moment. Réessaie dans une minute.", 502);
  }
}
