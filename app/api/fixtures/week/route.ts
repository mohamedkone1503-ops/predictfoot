import { guard, json } from "@/lib/http";
import { weekPicks } from "@/lib/service";

export async function GET() {
  return guard(async () => json({ picks: await weekPicks(400) }));
}
