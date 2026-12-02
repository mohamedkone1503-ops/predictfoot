import { guard, json } from "@/lib/http";
import { trackRecord } from "@/lib/service";

export async function GET() {
  return guard(async () => json(await trackRecord()));
}
