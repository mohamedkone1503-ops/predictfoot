import { guard, json } from "@/lib/http";
import { dailyCombos } from "@/lib/service";

export async function GET() {
  return guard(async () => json(await dailyCombos()));
}
