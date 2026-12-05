import { guard, publicJson } from "@/lib/http";
import { dailyValue } from "@/lib/service";

/** Public and cheap: are bookmaker odds really loaded right now? Drives what the landing promises. */
export async function GET() {
  return guard(async () => {
    const d = await dailyValue();
    return publicJson({ odds: d.odds && d.priced > 0 }, 1800);
  });
}
