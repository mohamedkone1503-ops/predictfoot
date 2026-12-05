// Locale helpers with no translations in them, safe to use in any page without shipping
// the dictionaries (see lib/i18n.ts for the server and components/App.tsx for the browser).
export type Locale = "fr" | "en" | "es";
export type Dict = Record<string, string>;
export const LOCALES: Locale[] = ["fr", "en", "es"];
export const LOCALE_TAG: Record<Locale, string> = { fr: "fr-FR", en: "en-GB", es: "es-ES" };
export const isLocale = (x: unknown): x is Locale => x === "fr" || x === "en" || x === "es";
export const pct = (x: number) => Math.round(x * 100);

/** `key` in `dict`, else in French, else the key itself, with `{name}` placeholders filled. */
export function fill(dict: Dict | undefined, fr: Dict, key: string, vars: Record<string, string | number> = {}): string {
  let s = dict?.[key] ?? fr[key] ?? key;
  for (const k in vars) s = s.split(`{${k}}`).join(String(vars[k]));
  return s;
}
