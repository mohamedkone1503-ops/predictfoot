// Server-side translations: every language is loaded. Pages use lib/locale.ts, and the
// browser loads only French plus the visitor's language (components/App.tsx).
import fr from "./dict/fr.json";
import en from "./dict/en.json";
import es from "./dict/es.json";
import { fill, type Dict, type Locale } from "./locale";

export { LOCALES, LOCALE_TAG, isLocale, pct, type Locale } from "./locale";

const D: Record<Locale, Dict> = { fr, en, es };

export function translate(locale: Locale, key: string, vars: Record<string, string | number> = {}): string {
  return fill(D[locale], D.fr, key, vars);
}
