import { bad, guard, json, localeOf } from "@/lib/http";
import { currentAccount, isPaid } from "@/lib/account";
import { checkLegs, MAX_LEGS, type LegInput } from "@/lib/comboService";
import { comboVerdict } from "@/lib/assistant";
import { track } from "@/lib/activity";

export const maxDuration = 60;

// "Analyse mon combiné": scores a combo the user built and explains the rating.
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const raw: unknown[] = Array.isArray(body?.legs) ? body.legs : [];
  const legs: LegInput[] = raw
    .filter((l): l is LegInput => {
      const x = l as LegInput;
      return typeof x?.team1Id === "string" && typeof x?.team2Id === "string" && x.team1Id !== x.team2Id && (typeof x.key === "string" || typeof x.scorer === "string");
    })
    .map((l) => ({ team1Id: l.team1Id, team2Id: l.team2Id, key: l.key, scorer: typeof l.scorer === "string" ? l.scorer.slice(0, 60) : undefined }));
  if (!legs.length || legs.length > MAX_LEGS) return bad(`Entre 1 et ${MAX_LEGS} paris`);
  const locale = localeOf(body?.locale);
  const acc = await currentAccount();
  if (acc === null) return bad("Connecte-toi pour analyser ton combiné.", 401);
  if (!isPaid(acc)) return bad("upgrade_required", 403);
  return guard(async () => {
    try {
      const { result, byId } = await checkLegs(legs, locale);
      const verdict = await comboVerdict(result, byId, locale);
      track("combo");
      return json({ ...result, fair: Number.isFinite(result.fair) ? result.fair : null, verdict });
    } catch (e) {
      const m = e instanceof Error ? e.message : "";
      if (m === "unknown_match" || m === "unknown_scorer") return bad(m, 404);
      throw e;
    }
  });
}
