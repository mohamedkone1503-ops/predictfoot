import { guard, publicJson } from "@/lib/http";
import { lastDayResults } from "@/lib/service";

/** Landing "yesterday's results": real scores next to the model's pre-match picks, every match of the day. */
export async function GET() {
  return guard(async () => publicJson(await lastDayResults(), 1800));
}
