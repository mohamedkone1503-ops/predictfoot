import { guard, publicJson } from "@/lib/http";
import { landingAccuracy } from "@/lib/service";

/** Real weekly accuracy for the landing page (recomputed from the backtest, so it moves each week). */
export async function GET() {
  return guard(async () => publicJson(await landingAccuracy(), 1800));
}
