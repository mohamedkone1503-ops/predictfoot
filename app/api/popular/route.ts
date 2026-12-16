import { guard, publicJson } from "@/lib/http";
import { popularMatches } from "@/lib/popularStore";

/** Matches the most members analysed, still to come or in progress (real counts, no names of members). */
export async function GET() {
  return guard(async () => publicJson({ matches: await popularMatches() }, 300));
}
