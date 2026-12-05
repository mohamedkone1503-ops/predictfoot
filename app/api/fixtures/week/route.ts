import { guard, publicJson } from "@/lib/http";
import { weekPicks } from "@/lib/service";

export async function GET() {
  return guard(async () => publicJson({ picks: await weekPicks(15) }, 300));
}
