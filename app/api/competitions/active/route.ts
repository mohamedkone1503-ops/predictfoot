import { provider } from "@/lib/data";
import { guard, json } from "@/lib/http";

export async function GET() {
  return guard(async () => json({ competitions: await provider().listCompetitions() }));
}
