import { createHash } from "node:crypto";
import { bad, guard, json, localeOf } from "@/lib/http";
import { track } from "@/lib/activity";
import { consumeAnalysis, currentAccount, isPaid } from "@/lib/account";
import { isLegKey } from "@/lib/comboService";
import { analyzeCoupon, type AnalyzeLegInput } from "@/lib/scan/analyze";
import { verdict } from "@/lib/scan/agent";
import { MAX_SELECTIONS } from "@/lib/scan/coupon";
import { allow, ANALYZE_LIMIT, callerId } from "@/lib/scan/limits";

export const maxDuration = 60;

const num = (x: unknown, min: number) => (typeof x === "number" && Number.isFinite(x) && x >= min && x < 1e10 ? x : null);

// Scanner IA, step 2: analyses the coupon the user has checked.
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const raw: unknown[] = Array.isArray(body?.legs) ? body.legs : [];
  const legs: AnalyzeLegInput[] = [];
  for (const x of raw) {
    const l = (x ?? {}) as Record<string, unknown>;
    if (typeof l.team1Id !== "string" || typeof l.team2Id !== "string" || l.team1Id === l.team2Id) return bad("Chaque sélection doit avoir deux équipes différentes.");
    const scorer = typeof l.scorer === "string" && l.scorer.trim() ? l.scorer.trim().slice(0, 60) : undefined;
    const key = isLegKey(l.key) ? l.key : "other";
    legs.push({ team1Id: l.team1Id.slice(0, 40), team2Id: l.team2Id.slice(0, 40), key: scorer ? undefined : key, scorer, odds: num(l.odds, 1.01), raw: typeof l.raw === "string" ? l.raw.slice(0, 120) : "" });
  }
  if (!legs.length || legs.length > MAX_SELECTIONS) return bad(`Entre 1 et ${MAX_SELECTIONS} sélections.`);
  const locale = localeOf(body?.locale);

  const acc = await currentAccount();
  if (acc === null) return bad("Connecte-toi pour analyser ton coupon.", 401);
  if (!isPaid(acc)) return bad("upgrade_required", 403);
  if (!allow(`analyze:${callerId(req, acc?.id)}`, ANALYZE_LIMIT.max, ANALYZE_LIMIT.ms)) return bad("rate_limited", 429);

  return guard(async () => {
    // One coupon uses one analysis of the day's allowance (the same coupon again is free today).
    if (acc) {
      const key = "scan:" + createHash("sha256").update(JSON.stringify(legs.map((l) => [l.team1Id, l.team2Id, l.key, l.scorer]))).digest("hex").slice(0, 24);
      const use = await consumeAnalysis(acc, key);
      if (!use.ok) return bad("limit_reached", 429);
      track("scan");
    }
    const report = await analyzeCoupon(
      { legs, stake: num(body?.stake, 0.01), totalOdds: num(body?.totalOdds, 1.01), potentialWin: num(body?.potentialWin, 0.01), bookmaker: typeof body?.bookmaker === "string" ? body.bookmaker.slice(0, 40) : null, currency: typeof body?.currency === "string" ? body.currency.slice(0, 8) : null },
      locale,
    );
    return json({ ...report, verdict: await verdict(report, locale) });
  });
}
