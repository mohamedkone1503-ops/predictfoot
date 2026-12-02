import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { currentAccount } from "@/lib/account";
import { adminStats, isAdmin, type AdminStats } from "@/lib/admin";
import { NeedLogin } from "@/components/Shell";
import "./admin.css";

// Admin space, for the owner only. Every check and every query runs on the server,
// with the service key that never reaches the browser.
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Admin · PredictFoot", robots: { index: false, follow: false } };

const PLAN_LABEL = { free: "Gratuit", starter: "Starter", pro: "Pro", lifetime: "Lifetime" } as const;
const nf = new Intl.NumberFormat("fr-FR");
const dfmt = (d: string, o: Intl.DateTimeFormatOptions) => new Date(d).toLocaleDateString("fr-FR", { timeZone: "Europe/Paris", ...o });

export default async function AdminPage() {
  const acc = await currentAccount();
  if (acc === undefined)
    return (
      <div className="col">
        <div className="card empty"><p>Les comptes ne sont pas configurés sur ce déploiement : l&apos;espace admin a besoin de Supabase.</p></div>
      </div>
    );
  if (acc === null) return <NeedLogin />;
  if (!(await isAdmin(acc))) notFound();

  const s = await adminStats();
  const paying = s.plans.filter((p) => p.plan !== "free").reduce((n, p) => n + p.count, 0);
  return (
    <div className="col wide admin">
      <header className="page-head">
        <h1>Espace admin</h1>
        <p>Les vrais chiffres de PredictFoot, visibles par toi seul.</p>
        <div className="sub">Mis à jour à {new Date(s.generatedAt).toLocaleTimeString("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit" })} · recharge la page pour actualiser</div>
      </header>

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
        <p className="adm-note">Pour l&apos;instant, une offre payante ne peut être attribuée qu&apos;à la main (table profiles), car le paiement n&apos;est pas branché.</p>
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

      <section className="card">
        <h2 className="sec-title">💶 Revenus</h2>
        <div className="adm-sim">
          <span className="adm-badge">Paiement simulé</span>
          <p>Aucun paiement réel n&apos;est encaissé pour l&apos;instant. Cette section affichera le chiffre d&apos;affaires du jour, du mois, le revenu mensuel récurrent et les derniers paiements dès que Stripe ou le Mobile Money sera branché.</p>
          <p className="muted">Aucun chiffre n&apos;est inventé ici : tant que rien n&apos;est encaissé, les revenus restent à 0.</p>
        </div>
        <div className="adm-tiles in">
          <Tile label="Encaissé aujourd'hui" value={0} suffix=" €" />
          <Tile label="Encaissé ce mois" value={0} suffix=" €" />
          <Tile label="Paiements" value={0} />
        </div>
      </section>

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
