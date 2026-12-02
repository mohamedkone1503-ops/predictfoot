import dict from "./dict.json";

export type Locale = "fr" | "en" | "es";
export const LOCALES: Locale[] = ["fr", "en", "es"];
export const LOCALE_TAG: Record<Locale, string> = { fr: "fr-FR", en: "en-GB", es: "es-ES" };
type Dict = Record<string, string>;
const D = dict as unknown as Record<Locale, Dict>;

export function translate(locale: Locale, key: string, vars: Record<string, string | number> = {}): string {
  let s = D[locale]?.[key] ?? D.fr[key] ?? key;
  for (const k in vars) s = s.split(`{${k}}`).join(String(vars[k]));
  return s;
}
export const isLocale = (x: unknown): x is Locale => x === "fr" || x === "en" || x === "es";
export const pct = (x: number) => Math.round(x * 100);
