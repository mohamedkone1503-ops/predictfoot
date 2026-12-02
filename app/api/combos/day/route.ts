import { bad, guard, json } from "@/lib/http";
import { currentAccount, isPaid } from "@/lib/account";
import { dailyCombos } from "@/lib/service";

export async function GET() {
  return guard(async () => {
    if (!isPaid(await currentAccount())) return bad("Réservé aux abonnés", 403);
    return json(await dailyCombos());
  });
}
