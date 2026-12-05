"use server";
// Changes made from /admin. Each action checks again, on the server, that the caller is the admin.
import { redirect } from "next/navigation";
import { currentAccount } from "@/lib/account";
import { addAffiliate, recordPayment, requireAdmin, setAffiliateActive, setCommission, setPromo } from "@/lib/affiliates";

async function run(fn: () => Promise<string | null>, ok: string, anchor: string) {
  await requireAdmin(await currentAccount());
  let err: string | null;
  try {
    err = await fn();
  } catch (e) {
    console.error(e);
    err = "Erreur inattendue, réessaie dans une minute.";
  }
  const q = new URLSearchParams(err ? { err } : { ok });
  redirect(`/admin?${q}#${anchor}`);
}

export async function addAffiliateAction(f: FormData) {
  await run(() => addAffiliate({ code: f.get("code"), name: f.get("name"), contact: f.get("contact") }), "Partenaire ajouté.", "partenaires");
}

export async function toggleAffiliateAction(f: FormData) {
  await run(() => setAffiliateActive(f.get("code"), f.get("active") === "1"), "Partenaire mis à jour.", "partenaires");
}

export async function commissionAction(f: FormData) {
  await run(() => setCommission(f.get("pct")), "Commission enregistrée.", "reglages");
}

export async function promoAction(f: FormData) {
  await run(
    () => setPromo({ price: f.get("price"), label: f.get("label"), until: f.get("until"), off: f.get("off") === "1" }),
    f.get("off") === "1" ? "Promo arrêtée." : "Promo enregistrée.",
    "reglages",
  );
}

export async function paymentAction(f: FormData) {
  await run(
    () => recordPayment({ email: f.get("email"), plan: f.get("plan"), amount: f.get("amount"), method: f.get("method"), note: f.get("note") }),
    "Paiement enregistré et offre activée.",
    "paiements",
  );
}
