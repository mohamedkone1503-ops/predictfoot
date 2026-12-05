import { bad, guard, json, localeOf } from "@/lib/http";
import { currentAccount } from "@/lib/account";
import { adminClient } from "@/lib/supabase/server";

// Browser push services only: the server sends to this address, so it must never be a site of
// the caller's choosing.
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /^(web\.push|[a-z0-9-]+\.push)\.apple\.com$/, /\.notify\.windows\.com$/, /^android\.googleapis\.com$/];
const pushHost = (u: string) => {
  try {
    const url = new URL(u);
    return url.protocol === "https:" && !url.port && PUSH_HOSTS.some((r) => r.test(url.hostname));
  } catch {
    return false;
  }
};

/** Remember this phone or browser for the signed-in user's notifications. */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const s = body?.subscription;
  const endpoint = typeof s?.endpoint === "string" ? s.endpoint : "";
  const p256dh = typeof s?.keys?.p256dh === "string" ? s.keys.p256dh : "";
  const auth = typeof s?.keys?.auth === "string" ? s.keys.auth : "";
  if (!pushHost(endpoint) || endpoint.length > 1000 || !p256dh || !auth || p256dh.length > 200 || auth.length > 100) return bad("Abonnement invalide");
  return guard(async () => {
    const acc = await currentAccount();
    if (!acc) return bad("Connecte-toi pour activer les notifications.", 401);
    const { error } = await adminClient()
      .from("push_subscriptions")
      .upsert({ endpoint, user_id: acc.id, p256dh, auth, locale: localeOf(body?.locale) }, { onConflict: "endpoint" });
    if (error) throw error;
    return json({ ok: true });
  });
}

/** Forget this phone or browser. */
export async function DELETE(req: Request) {
  const body = await req.json().catch(() => null);
  const endpoint = typeof body?.endpoint === "string" ? body.endpoint : "";
  if (!endpoint) return bad("endpoint requis");
  return guard(async () => {
    const acc = await currentAccount();
    if (!acc) return bad("Connecte-toi.", 401);
    await adminClient().from("push_subscriptions").delete().eq("endpoint", endpoint).eq("user_id", acc.id);
    return json({ ok: true });
  });
}
