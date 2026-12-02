import { guard, json } from "@/lib/http";
import { recentHits } from "@/lib/service";

/** Real counts for the unlock window ("our AI called N matches right yesterday"). */
export async function GET() {
  return guard(async () => json(await recentHits()));
}
