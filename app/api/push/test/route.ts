import { bad, guard, json } from "@/lib/http";
import { currentAccount } from "@/lib/account";
import { sendToUsers } from "@/lib/push";
import { translate } from "@/lib/i18n";

/** A test notification to the user's own devices (not counted in the daily maximum). */
export async function POST() {
  return guard(async () => {
    const acc = await currentAccount();
    if (!acc) return bad("Connecte-toi.", 401);
    const sent = await sendToUsers([acc.id], (l) => ({ title: translate(l, "pn_testTitle"), body: translate(l, "pn_testBody"), url: "/account#notifications", tag: "test" }));
    return json({ ok: sent.size > 0 });
  });
}
