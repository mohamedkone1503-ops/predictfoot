"use client";
import { useEffect, useState, type ReactNode } from "react";
import { useApp } from "./App";
import { PLANS, type PlanId } from "@/lib/plans";
import { supabase } from "@/lib/supabase/lazy";
import { refCode } from "@/lib/share";
import Link from "next/link";

/** The referral code this visitor arrived with, if any (see Shell); never their own. */
const invitedBy = (mail: string) => {
  try {
    const r = localStorage.getItem("pf_ref");
    return r && r !== refCode(mail) ? r : undefined;
  } catch {
    return undefined;
  }
};

export function ModalFrame({ children, wide, onClose }: { children: ReactNode; wide?: boolean; onClose(): void }) {
  const { t } = useApp();
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", k);
    return () => document.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? "wide" : ""}`} role="dialog" aria-modal="true">
        <button className="x" aria-label={t("close")} onClick={onClose}>×</button>
        {children}
      </div>
    </div>
  );
}

/** Sign-up consent: 18+, terms and privacy policy (required to create an account). */
function Agree({ on, set }: { on: boolean; set(v: boolean): void }) {
  const { t } = useApp();
  return (
    <label className="agree">
      <input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} />
      <span>
        {t("ag_pre")} <Link href="/legal/cgu" target="_blank">{t("ag_terms")}</Link> {t("ag_and")}{" "}
        <Link href="/legal/confidentialite" target="_blank">{t("ag_privacy")}</Link>
        {t("ag_post")}
      </span>
    </label>
  );
}

/** Line shown at sign-in: signing in (or creating an account with Google) means accepting the terms. */
function AgreeNote() {
  const { t } = useApp();
  return (
    <p className="faint" style={{ fontSize: 11.5, textAlign: "center", marginTop: 10 }}>
      {t("ag_note")} <Link href="/legal/cgu" target="_blank">{t("ag_terms")}</Link> · <Link href="/legal/confidentialite" target="_blank">{t("ag_privacy")}</Link> · <Link href="/legal/jeu-responsable" target="_blank">18+</Link>
    </p>
  );
}

function LocalAuth({ mode: initial }: { mode: "login" | "signup" }) {
  const app = useApp();
  const { t } = app;
  const [mode, setMode] = useState(initial);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [err, setErr] = useState("");
  const [agree, setAgree] = useState(false);
  const close = () => app.openModal(null);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) {
      setErr(t("e_req"));
      return;
    }
    if (mode === "signup" && !agree) return setErr(t("ag_err"));
    app.login(email.trim().toLowerCase(), name.trim() || undefined);
    app.toast(t("welcome", { n: name.trim() || email.split("@")[0] }));
    close();
  };
  return (
    <ModalFrame onClose={close}>
      <h2>{mode === "signup" ? t("auth_create") : t("auth_login")}</h2>
      <p className="muted" style={{ textAlign: "center", margin: "6px 0 0" }}>{mode === "signup" ? t("auth_createSub") : t("auth_loginSub")}</p>
      <form onSubmit={submit}>
        {mode === "signup" && (
          <div className="field">
            <input placeholder={t("name")} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
          </div>
        )}
        <div className="field">
          <input type="email" placeholder={t("email")} value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
        </div>
        {mode === "signup" && <Agree on={agree} set={setAgree} />}
        {err && <div className="err">{err}</div>}
        <button className="btn primary block" style={{ marginTop: 14 }}>{mode === "signup" ? t("doSignup") : t("doLogin")}</button>
      </form>
      <p className="faint" style={{ fontSize: 12, textAlign: "center", marginTop: 12 }}>
        {t("localAcc")}
      </p>
      <p style={{ textAlign: "center", marginTop: 8 }}>
        <button className="linkbtn" onClick={() => setMode(mode === "signup" ? "login" : "signup")}>{mode === "signup" ? t("haveAcc") : t("noAcc")}</button>
      </p>
      {mode === "login" && <AgreeNote />}
    </ModalFrame>
  );
}

/** Real accounts (Supabase): email + password with a verification code, Google, or a sign-in code. */
function RealAuth({ mode: initial }: { mode: "login" | "signup" }) {
  const app = useApp();
  const { t } = app;
  const [mode, setMode] = useState<"login" | "signup" | "otp">(initial);
  const [step, setStep] = useState<"form" | "code">("form");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [showPwd, setShowPwd] = useState(false);
  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [agree, setAgree] = useState(false);
  const close = () => app.openModal(null);
  const redirect = () => `${window.location.origin}/auth/callback`;
  const mail = email.trim().toLowerCase();
  const fail = (m?: string) => setErr(m && /invalid login/i.test(m) ? t("au_badLogin") : m && /already registered/i.test(m) ? t("au_exists") : m || t("au_error"));

  const done = async () => {
    await app.refresh();
    app.toast(t("welcome", { n: name.trim() || mail.split("@")[0] }));
    close();
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) return setErr(t("e_req"));
    setBusy(true);
    try {
      const sb = await supabase();
      if (!sb) return fail();
      if (step === "code") {
        const { error } = await sb.auth.verifyOtp({ email: mail, token: code.trim(), type: mode === "signup" ? "signup" : "email" });
        if (error) return fail(t("au_badCode"));
        return await done();
      }
      if (mode === "signup") {
        if (password.length < 8) return setErr(t("au_pwd8"));
        if (!agree) return setErr(t("ag_err"));
        const { data, error } = await sb.auth.signUp({ email: mail, password, options: { data: { name: name.trim(), ref: invitedBy(mail) }, emailRedirectTo: redirect() } });
        if (error) return fail(error.message);
        if (data.session) return await done(); // email confirmation turned off
        setStep("code");
      } else if (mode === "login") {
        const { error } = await sb.auth.signInWithPassword({ email: mail, password });
        if (error) return fail(error.message);
        await done();
      } else {
        const { error } = await sb.auth.signInWithOtp({ email: mail, options: { shouldCreateUser: false, emailRedirectTo: redirect() } });
        if (error) return fail(error.message);
        setStep("code");
      }
    } catch {
      fail();
    } finally {
      setBusy(false);
    }
  };

  const google = async () => {
    setErr("");
    if (mode === "signup" && !agree) return setErr(t("ag_err"));
    const sb = await supabase().catch(() => null);
    if (!sb) return fail();
    const { error } = await sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: redirect() } });
    if (error) fail(error.message);
  };

  const title = step === "code" ? t("au_checkMail") : mode === "signup" ? t("auth_create") : mode === "login" ? t("auth_login") : t("au_otpTitle");
  return (
    <ModalFrame onClose={close}>
      <h2>{title}</h2>
      <p className="muted" style={{ textAlign: "center", margin: "6px 0 0" }}>
        {step === "code" ? t("au_codeSent", { e: mail }) : mode === "signup" ? t("auth_createSub") : mode === "login" ? t("auth_loginSub") : t("au_otpSub")}
      </p>
      {step === "form" && mode !== "otp" && (
        <>
          <button className="btn block" style={{ marginTop: 14 }} onClick={google} type="button">
            <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.3 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.3 0-9.7-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
            {t("au_google")}
          </button>
          <div className="faint" style={{ textAlign: "center", fontSize: 12, margin: "12px 0 0" }}>{t("au_or")}</div>
        </>
      )}
      <form onSubmit={submit}>
        {step === "form" ? (
          <>
            {mode === "signup" && (
              <div className="field"><input placeholder={t("name")} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" /></div>
            )}
            <div className="field"><input type="email" placeholder={t("email")} value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required /></div>
            {mode !== "otp" && (
              <div className="field">
                <div className="pwd-wrap">
                  <input type={showPwd ? "text" : "password"} placeholder={t("au_pwd")} aria-label={t("au_pwd")} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === "signup" ? "new-password" : "current-password"} autoCapitalize="none" autoCorrect="off" spellCheck={false} required minLength={mode === "signup" ? 8 : 1} />
                  <button type="button" className="pwd-toggle" onClick={() => setShowPwd((v) => !v)} aria-label={showPwd ? t("au_pwdHide") : t("au_pwdShow")} title={showPwd ? t("au_pwdHide") : t("au_pwdShow")} aria-pressed={showPwd}>
                    {showPwd ? (
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><path d="M14.12 14.12a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>
                    ) : (
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                    )}
                  </button>
                </div>
              </div>
            )}
            {mode === "signup" && <Agree on={agree} set={setAgree} />}
          </>
        ) : (
          <div className="field">
            <input inputMode="numeric" autoComplete="one-time-code" placeholder={t("au_code")} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 10))} required style={{ textAlign: "center", letterSpacing: "0.3em", fontSize: 18 }} />
          </div>
        )}
        {err && <div className="err">{err}</div>}
        <button className="btn primary block" style={{ marginTop: 14 }} disabled={busy}>
          {busy ? "…" : step === "code" ? t("au_verify") : mode === "signup" ? t("doSignup") : mode === "login" ? t("doLogin") : t("au_sendCode")}
        </button>
      </form>
      {step === "code" && <p className="faint" style={{ fontSize: 12, textAlign: "center", marginTop: 10 }}>{t("au_orLink")}</p>}
      {step === "form" && (
        <p style={{ textAlign: "center", marginTop: 10, display: "flex", flexDirection: "column", gap: 6 }}>
          <button className="linkbtn" onClick={() => { setMode(mode === "signup" ? "login" : "signup"); setErr(""); }}>{mode === "signup" ? t("haveAcc") : t("noAcc")}</button>
          {mode === "login" && <button className="linkbtn" onClick={() => { setMode("otp"); setErr(""); }}>{t("au_forgot")}</button>}
          {mode === "otp" && <button className="linkbtn" onClick={() => { setMode("login"); setErr(""); }}>{t("au_backPwd")}</button>}
        </p>
      )}
      {step === "form" && mode === "login" && <AgreeNote />}
    </ModalFrame>
  );
}

function Auth({ mode }: { mode: "login" | "signup" }) {
  const app = useApp();
  return app.accounts ? <RealAuth mode={mode} /> : <LocalAuth mode={mode} />;
}

export function PlanCards() {
  const app = useApp();
  const { t, plan } = app;
  const [confirm, setConfirm] = useState<PlanId | null>(null);
  const card = (k: PlanId, per: string, feats: string[], cls: string, ribbon?: string, btn = "") => (
    <div key={k} className={`plan ${cls} ${plan === k ? "cur" : ""}`}>
      {ribbon && <span className="ribbon">{ribbon}</span>}
      <h3>{t(k)}</h3>
      <div className="price">
        {PLANS[k].price}
        <small> {per}</small>
      </div>
      {k === "lifetime" && <div style={{ color: "var(--win)", fontSize: 12 }}>{t("save")}</div>}
      <ul>{feats.map((f) => <li key={f}>{t(f)}</li>)}</ul>
      <button
        className={`btn block ${btn}`}
        disabled={plan === k}
        onClick={() => (!app.user ? app.openModal({ kind: "auth", mode: "signup" }) : app.accounts ? app.toast(t("paySoon")) : setConfirm(k))}
      >
        {plan === k ? t("current") : t("choose", { plan: t(k) })}
      </button>
    </div>
  );
  return (
    <>
      <div className="plans">
        {card("starter", t("perMonth"), ["f_1day", "f_reduced", "f_keystats", "f_nochat"], "")}
        {card("pro", t("perMonth"), ["f_unl", "f_full", "f_scen", "f_goals", "f_chat5", "f_comp"], "pop", t("popular"), "primary")}
        {card("lifetime", t("once"), ["f_lifeunl", "f_nomore", "f_prio", "f_chatunl", "f_comp"], "life", t("forLife"), "gold")}
      </div>
      {confirm && (
        <ModalFrame onClose={() => setConfirm(null)}>
          <h2>{t("demoPay")}</h2>
          <p className="muted" style={{ textAlign: "center" }}>{t("demoPayText", { plan: t(confirm) })}</p>
          <div className="grid2" style={{ marginTop: 16 }}>
            <button className="btn" onClick={() => setConfirm(null)}>{t("cancel")}</button>
            <button
              className="btn primary"
              onClick={() => {
                app.updateUser({ plan: confirm });
                app.toast(t("activated", { plan: t(confirm) }));
                setConfirm(null);
                app.openModal(null);
              }}
            >
              {t("confirm")}
            </button>
          </div>
        </ModalFrame>
      )}
    </>
  );
}

export function Modals() {
  const app = useApp();
  const m = app.modal;
  if (!m) return null;
  if (m.kind === "auth") return <Auth mode={m.mode} />;
  return (
    <ModalFrame wide onClose={() => app.openModal(null)}>
      <h2>{app.t("pl_title")}</h2>
      <p className="muted" style={{ textAlign: "center", margin: "6px 0 0" }}>{app.t("pl_sub")}</p>
      <PlanCards />
    </ModalFrame>
  );
}
