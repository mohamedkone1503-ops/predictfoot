import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { currentAccount } from "@/lib/account";
import { adminStats, isAdmin, type AdminStats } from "@/lib/admin";
import { partnerStats, type PartnerStats } from "@/lib/affiliates";
import { PRICES, fcfa } from "@/lib/plans";
import { addAffiliateAction, commissionAction, paymentAction, promoAction, toggleAffiliateAction } from "./actions";
import "./admin.css";

// Admin space, for the owner only. Every check and every query runs on the server,
// with the service key that never reaches the browser.
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Admin · PredictFoot", robots: { index: false, follow: false } };

const PLAN_LABEL = { free: "Gratuit", monthly: "Mensuel", annual: "Annuel", starter: "Starter (ancien)", pro: "Pro (ancien)", lifetime: "Lifetime (ancien)" } as const;
const nf = new Intl.NumberFormat("fr-FR");
const dfmt = (d: string, o: Intl.DateTimeFormatOptions) => new Date(d).toLocaleDateString("fr-FR", { timeZone: "Europe/Paris", ...o });

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const acc = await currentAccount();
  // Anyone who is not the admin (logged out, other accounts, demo mode) gets the same
  // "page not found" as a missing page: nothing hints that an admin space exists.
  if (!(await isAdmin(acc))) notFound();
  if (!acc) notFound();

  const [s, ps, q] = await Promise.all([adminStats(), partnerStats().catch(() => null), searchParams]);
  const paying = s.plans.filter((p) => p.plan !== "free").reduce((n, p) => n + p.count, 0);
  return (
    <div className="col wide admin">
      <header className="page-head">
        <h1>Espace admin</h1>
        <p>Les vrais chiffres de PredictFoot, visibles par toi seul.</p>
        <div className="sub">Mis à jour à {new Date(s.generatedAt).toLocaleTimeString("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit" })} · recharge la page pour actualiser</div>
      </header>

      {(q.ok || q.err) && <p className={q.err ? "adm-flash bad" : "adm-flash"} role="status">{q.err ?? q.ok}</p>}

      <section className="adm-tiles">
        <Tile label="Inscrits" value={s.users.total} sub={`+${nf.format(s.users.today)} aujourd'hui`} />
        <Tile label="Nouveaux (7 j)" value={s.users.week} sub={`${nf.format(s.users.month)} sur 30 jours`} />
        <Tile label="Actifs (7 j)" value={s.users.active7} sub="connectés cette semaine" />
        <Tile label="Abonnés" value={paying} sub={`sur ${nf.format(s.users.total)} comptes`} />
      </section>

      <section className="card">
        <h2 className="sec-title">📈 Inscriptions par jour (30 derniers jours)</h2>
        <Bars data={s.signups.map((d) => ({ day: d.day, n: d.n }))} unit="inscription" />
        <p className="adm-note">{nf.format(s.users.confirmed)} e-mails confirmés · {nf.format(s.users.referred)} inscrits via un parrainage</p>
      </section>

      <section className="card">
        <h2 className="sec-title">💳 Abonnés par offre</h2>
        <table className="adm-table">
          <thead><tr><th>Offre</th><th>Prix affiché</th><th className="r">Comptes</th><th className="r">Part</th></tr></thead>
          <tbody>
            {s.plans.map((p) => (
              <tr key={p.plan}>
                <td><b>{PLAN_LABEL[p.plan]}</b></td>
                <td className="muted">{p.price ?? "—"}</td>
                <td className="r num">{nf.format(p.count)}</td>
                <td className="r num muted">{s.users.total ? Math.round((p.count / s.users.total) * 100) : 0} %</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="adm-note">Tant que le paiement en ligne n&apos;est pas branché, une offre s&apos;active avec « Enregistrer un paiement » plus bas, après un paiement Mobile Money reçu.</p>
      </section>

      <section className="card">
        <h2 className="sec-title">⚡ Activité</h2>
        <div className="adm-tiles in">
          <Tile label="Analyses complètes aujourd'hui" value={s.today.analyses} />
          <Tile label="Messages IA aujourd'hui" value={s.today.chat} />
          <Tile label="Comptes actifs aujourd'hui" value={s.today.usersActive} />
          {s.bets && <Tile label="Paris notés au carnet" value={s.bets.total} sub={`${nf.format(s.bets.week)} cette semaine`} />}
        </div>
        {s.activity ? (
          <>
            <h3 className="adm-h3">Analyses lancées par jour</h3>
            <Bars data={s.activity.map((d) => ({ day: d.day, n: d.analysis }))} unit="analyse" />
            <ActivityTable rows={s.activity} />
          </>
        ) : (
          <p className="adm-warn">L&apos;historique jour par jour démarre dès que la mise à jour de la base (migration 0004) est appliquée. En attendant, seuls les chiffres du jour sont visibles.</p>
        )}
      </section>

      {ps ? <Partners ps={ps} /> : (
        <section className="card" id="partenaires">
          <h2 className="sec-title">🤝 Partenaires et revenus</h2>
          <p className="adm-warn">Les partenaires, les paiements et la promo s&apos;activent dès que la mise à jour de la base (migration 0007) est appliquée.</p>
        </section>
      )}

      <section className="card">
        <h2 className="sec-title">🆕 Derniers inscrits</h2>
        <div className="adm-scroll">
          <table className="adm-table">
            <thead><tr><th>Nom</th><th>E-mail</th><th>Offre</th><th className="r">Inscrit le</th></tr></thead>
            <tbody>
              {s.latest.map((u, i) => (
                <tr key={i}>
                  <td>{u.name}{u.referred && <span className="adm-tag">parrainé</span>}</td>
                  <td className="muted adm-mail">{u.email}</td>
                  <td>{PLAN_LABEL[u.plan]}</td>
                  <td className="r muted num">{dfmt(u.since, { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

const METHODS = ["Wave", "Orange Money", "MTN MoMo", "Moov Money", "Espèces", "Autre"];

function Partners({ ps }: { ps: PartnerStats }) {
  const r = ps.revenue;
  const pct = ps.commissionPct;
  return (
    <>
      <section className="card" id="paiements">
        <h2 className="sec-title">💶 Revenus</h2>
        <div className="adm-tiles in">
          <Tile label="Encaissé aujourd'hui" value={r.today} suffix=" FCFA" />
          <Tile label="Encaissé ce mois" value={r.month} suffix=" FCFA" />
          <Tile label="Encaissé au total" value={r.total} suffix=" FCFA" sub={`${nf.format(r.count)} paiement${r.count > 1 ? "s" : ""}`} />
          <Tile label="Via des partenaires" value={r.viaPartners} suffix=" FCFA" />
        </div>
        <p className="adm-note">Seuls les paiements réellement reçus et enregistrés ici sont comptés : aucun chiffre n&apos;est inventé.</p>

        <h3 className="adm-h3">Enregistrer un paiement reçu</h3>
        <form action={paymentAction} className="adm-form">
          <input name="email" type="email" required placeholder="E-mail du compte" aria-label="E-mail du compte" />
          <select name="plan" defaultValue="monthly" aria-label="Offre">
            <option value="monthly">Mensuel (1 mois)</option>
            <option value="annual">Annuel (12 mois)</option>
          </select>
          <input name="amount" inputMode="numeric" placeholder="Montant (vide = prix de son offre)" aria-label="Montant en FCFA" />
          <select name="method" defaultValue="Wave" aria-label="Moyen de paiement">
            {METHODS.map((m) => <option key={m}>{m}</option>)}
          </select>
          <input name="note" placeholder="Note (référence de transaction…)" aria-label="Note" />
          <button className="btn primary sm">Enregistrer et activer</button>
        </form>
        <p className="adm-note">Active ou prolonge l&apos;offre du compte (un mensuel ajoute 1 mois, l&apos;annuel 12 mois) et attribue le montant au partenaire qui a amené ce compte. Montant vide : {fcfa(PRICES.monthly)} au prix public, {fcfa(PRICES.affiliate)} si le compte vient d&apos;un partenaire, le prix promo s&apos;il y en a une, {fcfa(PRICES.annual)} pour l&apos;annuel.</p>

        {ps.payments.length > 0 && (
          <>
            <h3 className="adm-h3">Derniers paiements</h3>
            <div className="adm-scroll">
              <table className="adm-table">
                <thead><tr><th>Date</th><th>Compte</th><th>Offre</th><th className="r">Montant</th><th>Moyen</th><th>Partenaire</th><th className="r">Valable jusqu&apos;au</th></tr></thead>
                <tbody>
                  {ps.payments.map((p) => (
                    <tr key={p.id}>
                      <td className="muted num">{dfmt(p.createdAt, { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</td>
                      <td className="adm-mail">{p.email ?? "—"}</td>
                      <td>{PLAN_LABEL[p.plan]}</td>
                      <td className="r num">{fcfa(p.amount)}</td>
                      <td className="muted">{p.method}</td>
                      <td>{p.affiliate ?? <span className="muted">—</span>}</td>
                      <td className="r muted num">{p.periodEnd ? dfmt(p.periodEnd, { day: "2-digit", month: "short", year: "numeric" }) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      <section className="card" id="partenaires">
        <h2 className="sec-title">🤝 Partenaires (affiliés)</h2>
        <p className="adm-note" style={{ marginTop: 0 }}>
          Chaque partenaire a un lien <code>/p/CODE</code> et un code à taper sur la page Offres. Ses visiteurs paient le mensuel {fcfa(PRICES.affiliate)} au lieu de {fcfa(PRICES.monthly)}. Le premier partenaire d&apos;un compte reste le sien.
        </p>
        {ps.affiliates.length ? (
          <div className="adm-scroll">
            <table className="adm-table">
              <thead>
                <tr><th>Partenaire</th><th>Lien</th><th className="r">Clics</th><th className="r">Inscrits</th><th className="r">Abonnés actifs</th><th className="r">Encaissé</th><th className="r">Commission{pct != null ? ` (${pct} %)` : ""}</th><th /></tr>
              </thead>
              <tbody>
                {ps.affiliates.map((a) => (
                  <tr key={a.code} className={a.active ? "" : "adm-off"}>
                    <td><b>{a.name}</b>{a.contact && <div className="muted adm-mail">{a.contact}</div>}</td>
                    <td className="num"><code>/p/{a.code}</code></td>
                    <td className="r num">{nf.format(a.clicks)}</td>
                    <td className="r num">{nf.format(a.signups)}</td>
                    <td className="r num">{nf.format(a.subscribers)}</td>
                    <td className="r num">{fcfa(a.paid)}<div className="muted">{a.payments} paiement{a.payments > 1 ? "s" : ""}</div></td>
                    <td className="r num">{a.commission == null ? <span className="muted">à définir</span> : fcfa(a.commission)}</td>
                    <td className="r">
                      <form action={toggleAffiliateAction}>
                        <input type="hidden" name="code" value={a.code} />
                        <input type="hidden" name="active" value={a.active ? "0" : "1"} />
                        <button className="btn sm">{a.active ? "Désactiver" : "Réactiver"}</button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="muted">Aucun partenaire pour l&apos;instant. Ajoute le premier ci-dessous.</p>
        )}
        <h3 className="adm-h3">Ajouter un partenaire</h3>
        <form action={addAffiliateAction} className="adm-form">
          <input name="code" required pattern="[A-Za-z0-9]{3,20}" placeholder="Code (ex. MOMO)" aria-label="Code" />
          <input name="name" required placeholder="Nom du partenaire" aria-label="Nom" />
          <input name="contact" placeholder="WhatsApp, TikTok… (facultatif)" aria-label="Contact" />
          <button className="btn primary sm">Ajouter</button>
        </form>
      </section>

      <section className="card" id="reglages">
        <h2 className="sec-title">⚙️ Réglages des offres</h2>
        <h3 className="adm-h3" style={{ marginTop: 0 }}>Commission des partenaires</h3>
        <form action={commissionAction} className="adm-form">
          <input name="pct" inputMode="decimal" defaultValue={pct ?? ""} placeholder="ex. 20 (vide = pas encore décidé)" aria-label="Commission en %" />
          <button className="btn sm">Enregistrer</button>
        </form>
        <p className="adm-note">{pct == null ? "Pas encore décidée : la colonne Commission affiche « à définir »." : `Commission due = ${pct} % de ce que chaque partenaire a fait encaisser.`}</p>

        <h3 className="adm-h3">Promo événement (prix mensuel)</h3>
        <p className="adm-note" style={{ marginTop: 0 }}>
          {ps.promo.running
            ? `En cours : ${fcfa(ps.promo.price ?? 0)} par mois${ps.promo.label ? ` (« ${ps.promo.label} »)` : ""}${ps.promo.until ? `, jusqu'au ${dfmt(ps.promo.until + "T12:00:00Z", { day: "numeric", month: "long" })}` : ""}. Tout le monde la voit, partenaires compris.`
            : "Aucune promo en cours : le mensuel est à 12 000 FCFA (10 000 via un partenaire)."}
        </p>
        <form action={promoAction} className="adm-form">
          <input name="price" inputMode="numeric" required defaultValue={ps.promo.price ?? ""} placeholder={`Prix (${PRICES.promoFloor} à ${PRICES.monthly - 1})`} aria-label="Prix promo en FCFA" />
          <input name="label" defaultValue={ps.promo.label} placeholder="Nom affiché (ex. Spécial CAN)" aria-label="Nom de la promo" />
          <input name="until" type="date" defaultValue={ps.promo.until ?? ""} aria-label="Dernier jour" />
          <button className="btn primary sm">Lancer la promo</button>
        </form>
        {ps.promo.price != null && (
          <form action={promoAction} style={{ marginTop: 8 }}>
            <input type="hidden" name="off" value="1" />
            <button className="btn sm">Arrêter la promo</button>
          </form>
        )}
      </section>
    </>
  );
}

function Tile({ label, value, sub, suffix = "" }: { label: string; value: number; sub?: string; suffix?: string }) {
  return (
    <div className="adm-tile">
      <div className="label">{label}</div>
      <div className="v num">{nf.format(value)}{suffix}</div>
      {sub && <div className="s">{sub}</div>}
    </div>
  );
}

function Bars({ data, unit }: { data: { day: string; n: number }[]; unit: string }) {
  const max = Math.max(1, ...data.map((d) => d.n));
  const total = data.reduce((s, d) => s + d.n, 0);
  return (
    <figure className="adm-bars" aria-label={`${total} ${unit}s sur 30 jours`}>
      <div className="adm-plot">
        {data.map((d) => {
          const label = `${dfmt(d.day + "T12:00:00Z", { day: "numeric", month: "short" })} : ${d.n} ${unit}${d.n > 1 ? "s" : ""}`;
          return (
            <div key={d.day} className="adm-bar" tabIndex={0} aria-label={label} data-tip={label}>
              <i style={{ height: d.n ? `${Math.max(4, (d.n / max) * 100)}%` : 0 }} />
            </div>
          );
        })}
      </div>
      <figcaption className="adm-axis">
        <span>{dfmt(data[0].day + "T12:00:00Z", { day: "numeric", month: "short" })}</span>
        <span>max {nf.format(max)} / jour · total {nf.format(total)}</span>
        <span>aujourd&apos;hui</span>
      </figcaption>
    </figure>
  );
}

function ActivityTable({ rows }: { rows: NonNullable<AdminStats["activity"]> }) {
  const last = [...rows].reverse().slice(0, 7);
  return (
    <div className="adm-scroll">
      <table className="adm-table">
        <thead>
          <tr><th>Jour</th><th className="r">Analyses</th><th className="r">Complètes</th><th className="r">Messages IA</th><th className="r">Combinés vérifiés</th><th className="r">Coupons lus</th><th className="r">Scans</th></tr>
        </thead>
        <tbody>
          {last.map((d) => (
            <tr key={d.day}>
              <td>{dfmt(d.day + "T12:00:00Z", { weekday: "short", day: "numeric", month: "short" })}</td>
              <td className="r num">{d.analysis}</td>
              <td className="r num">{d.full}</td>
              <td className="r num">{d.chat}</td>
              <td className="r num">{d.combo}</td>
              <td className="r num">{d.coupon}</td>
              <td className="r num">{d.scan}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
