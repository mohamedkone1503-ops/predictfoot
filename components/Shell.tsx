"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useEffect, useState, type ReactNode } from "react";
import { useApp } from "./App";
import { Icon, Logo } from "./icons";
import { Modals } from "./Modals";
import { AssistantSheet } from "./AssistantSheet";
import { InstallSideButton } from "./InstallApp";
import { LegalLinks } from "./Legal";
import { BackButton } from "./BackNav";
import { PLANS } from "@/lib/plans";
import type { Locale } from "@/lib/locale";

export function Shell({ children }: { children: ReactNode }) {
  const app = useApp();
  const { t, user, plan, usage } = app;
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [ask, setAsk] = useState(false);
  // 3D tilt with a holographic sheen on cards that follow the pointer (mouse only).
  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const SEL = ".prob,.wk,.comp-item,.subcard,.plans>*,.tilt";
    let last: HTMLElement | null = null;
    const reset = (el: HTMLElement | null) => { if (el) { el.style.removeProperty("--rx"); el.style.removeProperty("--ry"); el.classList.remove("tilting"); } };
    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || document.documentElement.classList.contains("lite")) return;
      const el = (e.target as Element | null)?.closest?.(SEL) as HTMLElement | null;
      if (el !== last) { reset(last); last = el; }
      if (!el) return;
      const r = el.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      el.classList.add("tilting");
      el.style.setProperty("--rx", `${(0.5 - y) * 8}deg`);
      el.style.setProperty("--ry", `${(x - 0.5) * 10}deg`);
      el.style.setProperty("--mx", `${x * 100}%`);
      el.style.setProperty("--my", `${y * 100}%`);
    };
    const leave = () => { reset(last); last = null; };
    document.addEventListener("pointermove", move, { passive: true });
    document.addEventListener("pointerleave", leave);
    return () => { document.removeEventListener("pointermove", move); document.removeEventListener("pointerleave", leave); };
  }, []);

  // Installable app: the service worker (production only). The install button lives in InstallApp.
  const [lite, setLite] = useState(false);
  useEffect(() => {
    setLite(document.documentElement.classList.contains("lite"));
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);
  const toggleLite = () => {
    const on = !lite;
    setLite(on);
    document.documentElement.classList.toggle("lite", on);
    try { localStorage.setItem("pf_lite", on ? "1" : "0"); } catch { /* ignore */ }
  };

  // Referral: remember who invited this visitor (first link wins), for the sign-up.
  useEffect(() => {
    try {
      const ref = new URLSearchParams(location.search).get("ref")?.toUpperCase();
      if (ref && /^[A-Z0-9]{6}$/.test(ref) && !localStorage.getItem("pf_ref")) localStorage.setItem("pf_ref", ref);
    } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    setOpen(false);
    setAsk(false);
    app.openModal(null);
    window.scrollTo(0, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);
  const lim = PLANS[plan].daily;
  const full = !!user && lim !== Infinity && usage.used >= lim;
  const nav: [string, keyof typeof Icon, string][] = [
    ["/app", "chart", t("matches")],
    ["/combo", "combo", t("nav_combo")],
    ["/carnet", "book", t("nav_betlog")],
    ["/competitions", "cup", t("competitions")],
    ["/surs", "shield", t("nav_safe")],
    ["/value", "gem", t("nav_value")],
    ["/history", "hist", t("history")],
    ["/pricing", "card", t("pricing")],
  ];
  const on = (r: string) => path === r || path.startsWith(r + "/");
  const brand = (
    <>
      <Logo />
      <div>
        <b>
          Predict<span>Foot</span>
        </b>
        <small>{t("tag")}</small>
      </div>
    </>
  );
  // Signed-out visitors can use nothing in the app (Mohamed 2026-12-05): only the offers,
  // the legal pages, support (/account shows it) and shared combo links stay open. The page
  // itself is not mounted, so it fetches nothing; after signing in it shows where they were.
  const OPEN = ["/pricing", "/legal", "/account", "/s/"];
  const gated = app.accounts && !user && !OPEN.some((r) => path === r || path.startsWith(r.endsWith("/") ? r : r + "/"));
  // The marketing landing has its own full-width layout (no sidebar, no assistant button).
  if (path === "/" || path?.startsWith("/decouvrir")) {
    return (
      <>
        {children}
        <Modals />
      </>
    );
  }
  return (
    <>
      <div className="topbar">
        <div className="row" style={{ gap: 10 }}>
          <Suspense fallback={null}><BackButton variant="top" label={t("nav_back")} /></Suspense>
          <Link href="/app" className="row" style={{ textDecoration: "none", color: "inherit" }}>
            <Logo />
            <b style={{ fontFamily: "var(--font-display)", fontSize: 18 }}>
              Predict<span style={{ color: "var(--accent-2)" }}>Foot</span>
            </b>
          </Link>
        </div>
        <button className="icon-btn" aria-label="Menu" onClick={() => setOpen(true)}>
          {Icon.menu()}
        </button>
      </div>
      <div className={`scrim ${open ? "open" : ""}`} onClick={() => setOpen(false)} />
      <div className="ambient" aria-hidden="true"><i /><i /><i /><b /></div>
      <div className="shell">
        <aside className={`side ${open ? "open" : ""}`}>
          <div className="brand">{brand}</div>
          <div className="nav-label">{t("navSection")}</div>
          <nav className="nav">
            {nav.map(([r, i, l]) => (
              <Link key={r} href={r} className={on(r) ? "on" : ""}>
                {Icon[i]()}
                <span>{l}</span>
                {r === "/pricing" && (plan === "free" || plan === "starter") && <span className="pill">Premium</span>}
                {r === "/surs" && <span className="pill new">{t("new")}</span>}
              </Link>
            ))}
          </nav>
          <div className="side-foot">
            {user ? (
              <>
                <div className={`quota ${full ? "full" : ""}`}>
                  <div className="t">
                    {Icon.chart()}
                    {t("dailyAnalyses")}
                  </div>
                  <div className="v num">{lim === Infinity ? t("unlimited") : `${Math.min(usage.used, lim)} / ${lim}`}</div>
                  {lim !== Infinity && (
                    <div className="bar">
                      <i style={{ width: `${lim ? Math.min(100, (usage.used / lim) * 100) : 100}%` }} />
                    </div>
                  )}
                  {(full || lim === 0) && <div className="hint">{t("limitReached")}</div>}
                </div>
                <Link href="/account" className="side-btn" style={{ textDecoration: "none" }}>
                  {Icon.user()}
                  <span className="who">
                    <b>{user.name}</b>
                    <small>{t(plan)}</small>
                  </span>
                </Link>
                {user.admin && (
                  <Link href="/admin" className="side-btn" style={{ textDecoration: "none" }}>
                    {Icon.chart()}
                    <span>Espace admin</span>
                  </Link>
                )}
                <button className="side-btn" onClick={() => { app.logout(); app.toast("👋"); }}>
                  {Icon.out()}
                  <span>{t("logout")}</span>
                </button>
              </>
            ) : (
              <>
                <button className="side-btn" onClick={() => app.openModal({ kind: "auth", mode: "login" })}>
                  {Icon.user()}
                  <span>{t("login")}</span>
                </button>
                <button className="side-btn" onClick={() => app.openModal({ kind: "auth", mode: "signup" })}>
                  {Icon.user()}
                  <span>{t("signup")}</span>
                </button>
              </>
            )}
            <Link className="side-btn" href="/account#support" style={{ textDecoration: "none" }}>
              {Icon.mail()}
              <span>{t("support")}</span>
            </Link>
            <button className="side-btn" onClick={toggleLite} aria-pressed={lite}>
              {Icon.leaf()}
              <span>{t("lite")}</span>
              <span className={`switch ${lite ? "on" : ""}`} aria-hidden="true"><i /></span>
            </button>
            <InstallSideButton icon={Icon.phone()} />
            <label className="side-btn">
              {Icon.globe()}
              <select aria-label={t("lang")} value={app.locale} onChange={(e) => app.setLocale(e.target.value as Locale)}>
                <option value="fr">🇫🇷 Français</option>
                <option value="en">🇬🇧 English</option>
                <option value="es">🇪🇸 Español</option>
              </select>
            </label>
            <LegalLinks className="side-legal" />
          </div>
        </aside>
        <main className="main">
          <Suspense fallback={null}><BackButton variant="bar" label={t("nav_back")} /></Suspense>
          <div key={path} className="page-in">{gated ? (app.ready ? <LoginWall /> : null) : children}</div>
        </main>
      </div>
      <button className="btn primary ai-fab" onClick={() => setAsk(true)} aria-label={t("as_fab")}>
        <span className="ai-orb sm">{Icon.spark({ size: 15 })}</span>
        <span>{t("as_fab")}</span>
      </button>
      {ask && <AssistantSheet onClose={() => setAsk(false)} />}
      <Modals />
    </>
  );
}

/** Full-page invitation shown instead of any app page to signed-out visitors. */
function LoginWall() {
  const { t, openModal } = useApp();
  return (
    <div className="col">
      <div className="card empty" style={{ padding: "28px 18px" }}>
        <p style={{ fontSize: 34, margin: 0 }}>⚽</p>
        <h1 style={{ fontSize: 22, margin: "8px 0 6px" }}>{t("wall_title")}</h1>
        <p className="muted" style={{ margin: "0 auto", maxWidth: 420 }}>{t("wall_text")}</p>
        <ul className="muted" style={{ textAlign: "left", margin: "14px auto 0", maxWidth: 360, fontSize: 14, lineHeight: 1.7 }}>
          <li>{t("wall_b1")}</li>
          <li>{t("wall_b2")}</li>
          <li>{t("wall_b3")}</li>
        </ul>
        <div className="row" style={{ justifyContent: "center", marginTop: 16, gap: 10, flexWrap: "wrap" }}>
          <button className="btn primary" onClick={() => openModal({ kind: "auth", mode: "signup" })}>{t("wall_signup")}</button>
          <button className="btn" onClick={() => openModal({ kind: "auth", mode: "login" })}>{t("login")}</button>
        </div>
        <p className="faint" style={{ fontSize: 12.5, marginTop: 12 }}><Link href="/pricing">{t("wall_offers")}</Link></p>
      </div>
    </div>
  );
}

export function NeedLogin() {
  const { t, openModal } = useApp();
  return (
    <div className="col">
      <div className="card empty">
        <p>{t("needLogin")}</p>
        <div className="row" style={{ justifyContent: "center", marginTop: 12 }}>
          <button className="btn" onClick={() => openModal({ kind: "auth", mode: "login" })}>{t("login")}</button>
          <button className="btn primary" onClick={() => openModal({ kind: "auth", mode: "signup" })}>{t("signup")}</button>
        </div>
      </div>
    </div>
  );
}
