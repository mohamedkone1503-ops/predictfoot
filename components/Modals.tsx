"use client";
import { useEffect, useState, type ReactNode } from "react";
import { useApp } from "./App";
import { PLANS, type PlanId } from "@/lib/plans";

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

function Auth({ mode: initial }: { mode: "login" | "signup" }) {
  const app = useApp();
  const { t } = app;
  const [mode, setMode] = useState(initial);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [err, setErr] = useState("");
  const close = () => app.openModal(null);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) {
      setErr(t("e_req"));
      return;
    }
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
        {err && <div className="err">{err}</div>}
        <button className="btn primary block" style={{ marginTop: 14 }}>{mode === "signup" ? t("doSignup") : t("doLogin")}</button>
      </form>
      <p className="faint" style={{ fontSize: 12, textAlign: "center", marginTop: 12 }}>
        {t("localAcc")}
      </p>
      <p style={{ textAlign: "center", marginTop: 8 }}>
        <button className="linkbtn" onClick={() => setMode(mode === "signup" ? "login" : "signup")}>{mode === "signup" ? t("haveAcc") : t("noAcc")}</button>
      </p>
    </ModalFrame>
  );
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
        onClick={() => (app.user ? setConfirm(k) : app.openModal({ kind: "auth", mode: "signup" }))}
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
