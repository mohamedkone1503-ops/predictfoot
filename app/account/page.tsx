"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { refCode } from "@/lib/share";
import { useApp } from "@/components/App";
import { ModalFrame } from "@/components/Modals";
import { NeedLogin } from "@/components/Shell";
import { fmtDate } from "@/components/format";
import { NotifSettings } from "@/components/NotifSettings";
import { supabase } from "@/lib/supabase/lazy";

const SUPPORT = "support@predictfoot.app";

/** New password for the signed-in account (after "forgot password" or any time). */
function PasswordForm({ focus }: { focus?: boolean }) {
  const app = useApp();
  const { t } = app;
  const [pwd, setPwd] = useState("");
  const [pwd2, setPwd2] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    if (pwd.length < 8) return setMsg({ ok: false, text: t("au_pwd8") });
    if (pwd !== pwd2) return setMsg({ ok: false, text: t("pw_mismatch") });
    setBusy(true);
    try {
      const sb = await supabase();
      if (!sb) return setMsg({ ok: false, text: t("pw_fail") });
      const { error } = await sb.auth.updateUser({ password: pwd });
      if (error) {
        const same = /different|same/i.test(error.message);
        return setMsg({ ok: false, text: same ? t("pw_same") : t("pw_fail") });
      }
      setPwd("");
      setPwd2("");
      setMsg({ ok: true, text: t("pw_done") });
      app.toast(t("pw_done"));
    } catch {
      setMsg({ ok: false, text: t("pw_fail") });
    } finally {
      setBusy(false);
    }
  };
  return (
    <form id="password" onSubmit={save} style={{ display: "grid", gap: 8, marginTop: 12 }}>
      <b>{t("pw_title")}</b>
      <input autoFocus={focus} type={show ? "text" : "password"} placeholder={t("pw_new")} aria-label={t("pw_new")} value={pwd} onChange={(e) => setPwd(e.target.value)} autoComplete="new-password" autoCapitalize="none" autoCorrect="off" spellCheck={false} minLength={8} required />
      <input type={show ? "text" : "password"} placeholder={t("pw_again")} aria-label={t("pw_again")} value={pwd2} onChange={(e) => setPwd2(e.target.value)} autoComplete="new-password" autoCapitalize="none" autoCorrect="off" spellCheck={false} minLength={8} required />
      <label className="muted" style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 13 }}>
        <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> {t("pw_show")}
      </label>
      {msg && <p role="status" style={{ margin: 0, color: msg.ok ? "var(--win)" : "var(--loss)" }}>{msg.text}</p>}
      <button className="btn primary" type="submit" disabled={busy}>{busy ? "…" : t("pw_save")}</button>
    </form>
  );
}

function Support() {
  const app = useApp();
  const { t } = app;
  const copy = () => {
    const done = () => app.toast(t("copied"));
    try {
      navigator.clipboard.writeText(SUPPORT).then(done, done);
    } catch {
      done();
    }
  };
  return (
    <section className="card" id="support">
      <h2 className="sec-title">✉️ {t("a_supportTitle")}</h2>
      <p className="muted">{t("a_supportText")}</p>
      <div className="row"><b>{SUPPORT}</b><button className="btn sm" onClick={copy}>{t("copy")}</button></div>
    </section>
  );
}

export default function Account() {
  const app = useApp();
  const { t, locale, user, plan } = app;
  const [editing, setEditing] = useState(false);
  const [email, setEmail] = useState("");
  const [step, setStep] = useState<null | "retain" | "confirm">(null);
  // Arrived from "forgot password" (code or e-mail link): the new-password form comes first.
  const [reset, setReset] = useState(false);
  useEffect(() => {
    const u = new URL(window.location.href);
    if (u.searchParams.get("pwd") !== "1") return;
    setReset(true);
    u.searchParams.delete("pwd");
    window.history.replaceState(null, "", u.pathname + u.search + u.hash);
  }, []);
  // Links such as "Support" point to /account#support: scroll there once the page has rendered.
  useEffect(() => {
    if (app.ready && location.hash === "#support") document.getElementById("support")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [app.ready, user]);
  if (!app.ready) return null;
  // Visitors without an account still need the support contact (footer and menu "Support" links).
  if (!user)
    return (
      <>
        <NeedLogin />
        <div className="col"><Support /></div>
      </>
    );
  return (
    <div className="col">
      <header className="page-head"><h1>{t("a_title")}</h1><p>{t("a_sub")}</p></header>
      {reset && app.accounts && (
        <section className="card" style={{ borderColor: "var(--accent, #3b82f6)" }}>
          <h2 className="sec-title">🔑 {t("pw_resetTitle")}</h2>
          <p className="muted" style={{ margin: 0 }}>{t("pw_resetText")}</p>
          <PasswordForm focus />
        </section>
      )}
      <section className="card">
        <h2 className="sec-title">👤 {t("a_info")}</h2>
        <div className="kv">
          <span className="muted">{t("a_email")}</span>
          {editing ? (
            <form className="row" onSubmit={(e) => { e.preventDefault(); if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { app.updateUser({ email: email.trim().toLowerCase() }); setEditing(false); app.toast(t("emailUpdated")); } }}>
              <input className="field" style={{ padding: 8, borderRadius: 8, background: "#050a17", border: "1px solid var(--line-2)" }} value={email} onChange={(e) => setEmail(e.target.value)} type="email" />
              <button className="btn sm primary">{t("saveBtn")}</button>
            </form>
          ) : (
            <span>{user.email} {!app.accounts && <button className="linkbtn" onClick={() => { setEmail(user.email); setEditing(true); }}>{t("edit")}</button>}</span>
          )}
        </div>
        <div className="kv"><span className="muted">{t("a_since")}</span><span>{fmtDate(locale, user.since, { day: "numeric", month: "long", year: "numeric" })}</span></div>
      </section>
      <section className="card">
        <h2 className="sec-title">💳 {t("a_sub2")}</h2>
        <div className="kv"><span className="muted">{t("a_plan")}</span><b>{t(plan)}</b></div>
        <div className="kv"><span className="muted">{t("a_status")}</span><span>{plan === "free" ? t("a_none") : `✅ ${t("active")}${user.discount ? " · -50 %" : ""}${user.planUntil ? ` · ${t("a_until", { d: fmtDate(locale, user.planUntil, { day: "numeric", month: "long", year: "numeric" }) })}` : ""}`}</span></div>
        <div className="row" style={{ marginTop: 12, flexWrap: "wrap" }}>
          {plan === "free" ? <Link className="btn primary" href="/pricing">{t("a_see")}</Link> : (
            <>
              {plan === "monthly" && <button className="btn gold" onClick={() => app.openModal({ kind: "plans" })}>{t("a_goLife")}</button>}
              {plan !== "lifetime" && !app.accounts && <button className="btn" onClick={() => setStep(user.discount ? "confirm" : "retain")}>{t("a_cancelSub")}</button>}
            </>
          )}
        </div>
      </section>
      <Referral />
      <NotifSettings />
      <section className="card">
        <h2 className="sec-title">🔐 {t("a_security")}</h2>
        <p className="muted" style={{ margin: 0 }}>{app.accounts ? t("au_secure") : t("localAcc")}</p>
        {app.accounts && !reset && <PasswordForm />}
      </section>
      <Support />
      {step === "retain" && (
        <ModalFrame onClose={() => setStep(null)}>
          <h2>🎁 {t("r_title")}</h2>
          <p className="muted" style={{ textAlign: "center" }}>{t("r_text")}</p>
          <div className="stack" style={{ marginTop: 16 }}>
            <button className="btn primary block" onClick={() => { app.updateUser({ discount: true }); setStep(null); app.toast(t("r_thanks")); }}>{t("r_take")}</button>
            <button className="btn block" onClick={() => setStep("confirm")}>{t("r_no")}</button>
          </div>
        </ModalFrame>
      )}
      {step === "confirm" && (
        <ModalFrame onClose={() => setStep(null)}>
          <h2>{t("r_sure")}</h2>
          <p className="muted" style={{ textAlign: "center" }}>{t("r_lose")}</p>
          <div className="grid2" style={{ marginTop: 16 }}>
            <button className="btn" onClick={() => setStep(null)}>{t("r_back")}</button>
            <button className="btn" style={{ borderColor: "var(--loss)", color: "var(--loss)" }} onClick={() => { app.updateUser({ plan: "free", discount: false }); setStep(null); app.toast(t("r_done")); }}>{t("r_do")}</button>
          </div>
        </ModalFrame>
      )}
    </div>
  );
}

/** Referral link: share it on WhatsApp; the count of sign-ups is real (accounts only). */
function Referral() {
  const app = useApp();
  const { t, user } = app;
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    if (!app.accounts) return;
    fetch("/api/referrals").then((r) => r.json()).then((j) => setCount(typeof j.count === "number" ? j.count : null), () => {});
  }, [app.accounts]);
  if (!user) return null;
  const code = refCode(user.email);
  const link = typeof location !== "undefined" ? `${location.origin}/?ref=${code}` : `/?ref=${code}`;
  const copy = () => {
    const done = () => app.toast(t("copied"));
    try { navigator.clipboard.writeText(link).then(done, done); } catch { done(); }
  };
  return (
    <section className="card ref-card">
      <h2 className="sec-title">🤝 {t("rf_title")}</h2>
      <p className="muted" style={{ margin: "0 0 10px", fontSize: 13.5 }}>{t("rf_text")}</p>
      <div className="ref-link"><code>{link}</code></div>
      <div className="share-row">
        <a className="btn wa" href={`https://wa.me/?text=${encodeURIComponent(`${t("rf_msg")}\n${link}`)}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>
        <button className="btn" onClick={copy}>🔗 {t("sh_copy")}</button>
      </div>
      <div className="kv" style={{ marginTop: 10 }}>
        <span className="muted">{t("rf_code")}</span><b className="num">{code}</b>
      </div>
      {count !== null && <div className="kv"><span className="muted">{t("rf_count")}</span><b className="num">{count}</b></div>}
    </section>
  );
}
