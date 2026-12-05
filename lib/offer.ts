// Server side of the offers: settings set in /admin, partner codes, and the price a visitor sees.
import { cookies } from "next/headers";
import type { Account } from "./account";
import { activePromo, cleanAffCode, offerFor, type Promo, type VisitorOffer } from "./plans";
import { accountsEnabled } from "./supabase/env";
import { adminClient } from "./supabase/server";

/** Cookie holding the partner code of a visitor who came through a partner link (30 days). */
export const AFF_COOKIE = "pf_aff";
export const AFF_DAYS = 30;

export interface Settings {
  promo: Promo | null;
  /** Commission rate in %, null while not decided. */
  commissionPct: number | null;
  /** Raw promo as saved, even if not running now (shown in /admin). */
  promoSaved: Partial<Promo> | null;
}

let cache: { at: number; s: Settings } | null = null;

/** Settings from the database, kept 30 s per server. Defaults (no promo, no rate) when absent. */
export async function settings(fresh = false): Promise<Settings> {
  if (!fresh && cache && Date.now() - cache.at < 30_000) return cache.s;
  const s: Settings = { promo: null, commissionPct: null, promoSaved: null };
  if (accountsEnabled()) {
    const { data, error } = await adminClient().from("app_settings").select("key,value");
    if (!error && data) {
      for (const r of data as { key: string; value: unknown }[]) {
        if (r.key === "promo" && r.value && typeof r.value === "object") {
          s.promoSaved = r.value as Partial<Promo>;
          s.promo = activePromo(s.promoSaved);
        }
        if (r.key === "commission_pct" && r.value != null && Number.isFinite(Number(r.value))) s.commissionPct = Number(r.value);
      }
    }
  }
  cache = { at: Date.now(), s };
  return s;
}
export const dropSettingsCache = () => {
  cache = null;
};

export async function saveSetting(key: "promo" | "commission_pct", value: unknown) {
  const { error } = await adminClient().from("app_settings").upsert({ key, value, updated_at: new Date().toISOString() });
  if (error) throw error;
  dropSettingsCache();
}

/** An active partner by code, or null (also null while the partner tables do not exist yet). */
export async function findAffiliate(code: unknown): Promise<{ code: string; name: string } | null> {
  const c = cleanAffCode(code);
  if (!c || !accountsEnabled()) return null;
  const { data, error } = await adminClient().from("affiliates").select("code,name,active").eq("code", c).maybeSingle();
  return !error && data?.active ? { code: data.code, name: data.name } : null;
}

/** Partner code from this visitor's cookie, if any (not checked). */
export async function cookieAffiliate() {
  return cleanAffCode((await cookies()).get(AFF_COOKIE)?.value);
}

export async function setAffCookie(code: string) {
  (await cookies()).set(AFF_COOKIE, code, { httpOnly: true, sameSite: "lax", secure: true, path: "/", maxAge: AFF_DAYS * 86400 });
}

/**
 * Ties the visitor's partner cookie to their account: once, first partner wins, and only before
 * they paid anything (a paying member who clicks a link later does not change partner).
 */
export async function claimAffiliate(acc: Account, typed?: string) {
  if (acc.affiliate) return acc.affiliate;
  const code = typed ?? (await cookieAffiliate());
  if (!code) return null;
  const aff = await findAffiliate(code);
  if (!aff) return null;
  const sb = adminClient();
  const { count } = await sb.from("payments").select("id", { count: "exact", head: true }).eq("user_id", acc.id);
  if (count) return null;
  const { error } = await sb
    .from("profiles")
    .update({ affiliate: aff.code, affiliate_at: new Date().toISOString() })
    .eq("id", acc.id)
    .is("affiliate", null);
  return error ? null : aff.code;
}

/** The prices this visitor sees: partner price with a partner code (cookie or account), promo when one runs. */
export async function visitorOffer(acc: Account | null | undefined, typed?: string): Promise<VisitorOffer> {
  const [s, code] = await Promise.all([settings(), typed ?? acc?.affiliate ?? cookieAffiliate()]);
  const affiliate = code ? await findAffiliate(code) : null;
  return {
    ...offerFor({ affiliate: Boolean(affiliate), promo: s.promo }),
    affiliate,
    promoLabel: s.promo?.label || null,
    promoUntil: s.promo?.until ?? null,
  };
}
