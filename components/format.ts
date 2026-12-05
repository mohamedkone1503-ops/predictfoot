import { LOCALE_TAG, type Locale } from "@/lib/locale";
export const fmtDate = (l: Locale, d: string | Date, o: Intl.DateTimeFormatOptions = { day: "2-digit", month: "short" }) => new Date(d).toLocaleDateString(LOCALE_TAG[l], o);
export const fmtTime = (l: Locale, d: string | Date) => new Date(d).toLocaleTimeString(LOCALE_TAG[l], { hour: "2-digit", minute: "2-digit" });
export const compLabel = (l: Locale, c: { name: string; nameEn?: string } | null | undefined) => (c ? (l !== "fr" && c.nameEn ? c.nameEn : c.name) : "");
