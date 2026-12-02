import { guard, json } from "@/lib/http";
import { landingAccuracy } from "@/lib/service";

/** Real weekly accuracy for the landing page (recomputed from the backtest, so it moves each week). */
export async function GET() {
  return guard(async () => json(await landingAccuracy()));
}
