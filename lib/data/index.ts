import { unstable_cache } from "next/cache";
import type { DataProvider } from "../types";
import type { CacheFn } from "./apiFootball";
import { createCombinedProvider } from "./combined";
import { demoProvider } from "./demo";
import { footballDataProvider } from "./footballData";

// Next's data cache, shared by every server instance; a thrown error is not cached.
const nextCache: CacheFn = (key, ttl, fn) => unstable_cache(fn, [key], { revalidate: ttl })();

let combined: DataProvider | null = null;

/**
 * Real data when FOOTBALL_DATA_API_KEY is set (plus API-Football competitions when
 * API_FOOTBALL_KEY is also set), demo data otherwise.
 */
export function provider(): DataProvider {
  if (!process.env.FOOTBALL_DATA_API_KEY) return demoProvider;
  if (!process.env.API_FOOTBALL_KEY) return footballDataProvider;
  return (combined ??= createCombinedProvider(nextCache));
}
