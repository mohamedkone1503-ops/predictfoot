import { guard, json } from "@/lib/http";
import { valueRecord } from "@/lib/valueStore";

/** The public record of every value bet published: wins and losses, nothing hidden. */
export async function GET() {
  return guard(async () => json(await valueRecord()));
}
