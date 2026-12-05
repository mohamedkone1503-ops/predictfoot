import { provider } from "@/lib/data";
import { guard, publicJson } from "@/lib/http";

export async function GET() {
  return guard(async () => publicJson({ competitions: await provider().listCompetitions() }, 600));
}
