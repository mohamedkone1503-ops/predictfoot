"use client";
import { useEffect, useState } from "react";
import { useApp } from "./App";

type Prefs = { notif_daily: boolean; notif_kickoff: boolean; notif_results: boolean; notif_max: number; notif_value?: boolean };
const MAX = [10, 3, 1, 0] as const;

const b64 = (s: string) => {
  const pad = "=".repeat((4 - (s.length % 4)) % 4);
  const raw = atob((s + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};

/** Phone notifications: turn them on for this device, choose what and how often. */
export function NotifSettings() {
  const app = useApp();
  const { t, locale } = app;
  const [support, setSupport] = useState<"ok" | "ios" | "no" | null>(null);
  const [perm, setPerm] = useState<NotificationPermission>("default");
  const [sub, setSub] = useState<PushSubscription | null>(null);
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
      setSupport(ios && !standalone ? "ios" : "no");
      return;
    }
    setSupport("ok");
    setPerm(Notification.permission);
    navigator.serviceWorker.getRegistration().then((r) => r?.pushManager.getSubscription()).then((s) => setSub(s ?? null), () => {});
  }, []);
  useEffect(() => {
    if (!app.accounts) return;
    fetch("/api/push/prefs", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((j) => j?.prefs && setPrefs(j.prefs), () => {});
  }, [app.accounts]);

  if (!app.accounts) {
    return (
      <section className="card" id="notifications">
        <h2 className="sec-title">🔔 {t("nt_title")}</h2>
        <p className="muted">{t("nt_needAccount")}</p>
      </section>
    );
  }

  const enable = async () => {
    setBusy(true);
    try {
      const p = await Notification.requestPermission();
      setPerm(p);
      if (p !== "granted") return;
      const reg = (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register("/sw.js"));
      await navigator.serviceWorker.ready;
      const { key } = await fetch("/api/push/key").then((r) => r.json());
      const s = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(key) }));
      const r = await fetch("/api/push/subscribe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ subscription: s.toJSON(), locale }) });
      if (!r.ok) throw new Error(String(r.status));
      setSub(s);
      await fetch("/api/push/test", { method: "POST" });
      app.toast(t("nt_testSent"));
    } catch {
      app.toast("⚠️ " + t("nt_unsupported"));
    } finally {
      setBusy(false);
    }
  };
  const disable = async () => {
    if (!sub) return;
    setBusy(true);
    await fetch("/api/push/subscribe", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => {});
    await sub.unsubscribe().catch(() => {});
    setSub(null);
    setBusy(false);
  };
  const save = async (p: Partial<Prefs>) => {
    if (!prefs) return;
    const next = { ...prefs, ...p };
    setPrefs(next);
    const r = await fetch("/api/push/prefs", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(next) }).catch(() => null);
    app.toast(r?.ok ? t("nt_saved") : "⚠️");
  };
  const test = async () => {
    const r = await fetch("/api/push/test", { method: "POST" }).then((x) => x.json()).catch(() => null);
    app.toast(r?.ok ? t("nt_testSent") : "⚠️");
  };

  const toggles: [keyof Prefs, string][] = [
    ["notif_daily", "nt_daily"],
    ["notif_kickoff", "nt_kickoff"],
    ["notif_results", "nt_results"],
    ...(prefs && typeof prefs.notif_value === "boolean" ? [["notif_value", "nt_value"] as [keyof Prefs, string]] : []),
  ];

  return (
    <section className="card" id="notifications">
      <h2 className="sec-title">🔔 {t("nt_title")}</h2>
      <p className="muted" style={{ marginTop: 0 }}>{t("nt_sub")}</p>
      {support === "ios" ? (
        <p className="muted">📲 {t("nt_ios")}</p>
      ) : support === "no" ? (
        <p className="muted">{t("nt_unsupported")}</p>
      ) : perm === "denied" ? (
        <p className="muted">{t("nt_denied")}</p>
      ) : sub ? (
        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          <span className="hok">✅ {t("nt_on")}</span>
          <button className="btn sm" onClick={test}>{t("nt_test")}</button>
          <button className="btn sm" disabled={busy} onClick={disable}>{t("nt_disable")}</button>
        </div>
      ) : support === "ok" ? (
        <button className="btn primary" disabled={busy} onClick={enable}>🔔 {t("nt_enable")}</button>
      ) : null}
      {prefs && (
        <div style={{ marginTop: 14 }}>
          {toggles.map(([k, label]) => (
            <button key={k} className="kv ntog" style={{ width: "100%" }} onClick={() => save({ [k]: !prefs[k] })} aria-pressed={Boolean(prefs[k])}>
              <span>{t(label)}</span>
              <span className={`switch${prefs[k] ? " on" : ""}`}><i /></span>
            </button>
          ))}
          <div className="kv">
            <span>{t("nt_max")}</span>
            <select value={prefs.notif_max} onChange={(e) => save({ notif_max: Number(e.target.value) })} aria-label={t("nt_max")}>
              {MAX.map((n) => <option key={n} value={n}>{t(`nt_max${n}`)}</option>)}
            </select>
          </div>
          <p className="faint" style={{ fontSize: 11.5, margin: "8px 0 0" }}>{t("nt_night")}</p>
        </div>
      )}
    </section>
  );
}
