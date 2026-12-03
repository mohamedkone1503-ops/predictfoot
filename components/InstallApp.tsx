"use client";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useApp } from "./App";
import { ModalFrame } from "./Modals";

// "Install the app" without any store: PredictFoot is a PWA (see app/manifest.ts, start_url /app).
// Android/Chrome: the browser's native install prompt (beforeinstallprompt).
// iPhone/iPad: no prompt exists, so we show a 2-step guide (Safari > Share > Add to Home Screen).

type Prompt = Event & { prompt(): Promise<void>; userChoice?: Promise<{ outcome: string }> };
type OS = "ios" | "android";

// The browser can fire beforeinstallprompt before React mounts: catch it at module load.
let deferred: Prompt | null = null;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e as Prompt;
    emit();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    try { localStorage.setItem("pf_installed", "1"); } catch { /* ignore */ }
    emit();
  });
}

/** True when PredictFoot already runs as the installed app (home-screen icon). */
export function isStandalone() {
  if (typeof window === "undefined") return false;
  return window.matchMedia?.("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

function detectOS(): OS | null {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "ios";
  if (/Android/i.test(ua)) return "android";
  return null;
}

export function useInstall() {
  const [, force] = useState(0);
  const [env, setEnv] = useState<{ ready: boolean; installed: boolean; os: OS | null }>({ ready: false, installed: false, os: null });
  useEffect(() => {
    const f = () => {
      force((n) => n + 1);
      setEnv((e) => ({ ...e, installed: isStandalone() }));
    };
    subs.add(f);
    setEnv({ ready: true, installed: isStandalone(), os: detectOS() });
    return () => { subs.delete(f); };
  }, []);
  return { ...env, canPrompt: !!deferred };
}

/** Runs the native prompt when the browser offers one; returns false when a guide is needed instead. */
async function nativeInstall(): Promise<boolean> {
  const p = deferred;
  if (!p) return false;
  deferred = null;
  emit();
  await p.prompt().catch(() => {});
  return true;
}

const Apple = ({ size = 16 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M16.4 12.6c0-2.4 2-3.6 2.1-3.7-1.1-1.7-2.9-1.9-3.5-1.9-1.5-.2-2.9.9-3.7.9-.8 0-1.9-.9-3.2-.8-1.6 0-3.2 1-4 2.5-1.7 3-.4 7.4 1.2 9.8.8 1.2 1.8 2.5 3 2.4 1.2 0 1.7-.8 3.1-.8 1.5 0 1.9.8 3.2.8 1.3 0 2.2-1.2 3-2.4.9-1.4 1.3-2.7 1.3-2.8 0 0-2.5-1-2.5-4zM14 5.4c.7-.8 1.1-1.9 1-3-1 0-2.1.7-2.8 1.5-.6.7-1.2 1.8-1 2.9 1.1.1 2.1-.6 2.8-1.4z" />
  </svg>
);
const Android = ({ size = 16 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M6 9.5h12v7.2c0 .7-.6 1.3-1.3 1.3H16v2.6a1.2 1.2 0 0 1-2.4 0V18h-3.2v2.6a1.2 1.2 0 0 1-2.4 0V18h-.7C6.6 18 6 17.4 6 16.7V9.5zM3.7 9.6a1.2 1.2 0 0 1 2.4 0v5a1.2 1.2 0 0 1-2.4 0v-5zm14.2 0a1.2 1.2 0 0 1 2.4 0v5a1.2 1.2 0 0 1-2.4 0v-5zM6.1 8.8c.2-2 1.4-3.6 3.1-4.4L8.3 2.8a.3.3 0 0 1 .5-.3l1 1.6a6.4 6.4 0 0 1 4.4 0l1-1.6a.3.3 0 0 1 .5.3l-.9 1.6c1.7.8 2.9 2.4 3.1 4.4H6.1zm3.4-2.4a.6.6 0 1 0 0 1.2.6.6 0 0 0 0-1.2zm5 0a.6.6 0 1 0 0 1.2.6.6 0 0 0 0-1.2z" />
  </svg>
);

function Guide({ os, onClose }: { os: OS; onClose(): void }) {
  const { t } = useApp();
  const [tab, setTab] = useState<OS>(os);
  const steps = tab === "ios" ? [t("in_ios_1"), t("in_ios_2")] : [t("in_and_1"), t("in_and_2")];
  // Portal: the landing's sticky top bar would otherwise trap the fixed overlay inside itself.
  return createPortal(
    <ModalFrame onClose={onClose}>
      <h2>📲 {t("in_title")}</h2>
      <div className="in-tabs" role="tablist">
        <button role="tab" aria-selected={tab === "ios"} className={tab === "ios" ? "on" : ""} onClick={() => setTab("ios")}><Apple /> iPhone</button>
        <button role="tab" aria-selected={tab === "android"} className={tab === "android" ? "on" : ""} onClick={() => setTab("android")}><Android /> Android</button>
      </div>
      <ol className="in-steps">
        {steps.map((s, i) => (
          <li key={s}><b>{i + 1}</b><span>{s}</span></li>
        ))}
      </ol>
      {tab === "ios" && <p className="faint" style={{ textAlign: "center", fontSize: 12 }}>{t("in_ios_safari")}</p>}
      <p className="muted" style={{ textAlign: "center" }}>{t("in_done")}</p>
      <button className="btn primary block" onClick={onClose}>{t("in_ok")}</button>
    </ModalFrame>,
    document.body,
  );
}

/** Two small Apple / Android buttons for the landing's top bar. Hidden inside the installed app. */
export function InstallButtons() {
  const { t } = useApp();
  const ins = useInstall();
  const [guide, setGuide] = useState<OS | null>(null);
  if (!ins.ready || ins.installed) return null;
  const go = async (os: OS) => {
    // Android button: native prompt when the browser offers it (Chrome/Edge/Samsung), else the guide.
    if (os === "android" && ins.os !== "ios" && (await nativeInstall())) return;
    setGuide(os);
  };
  return (
    <>
      <div className="lp-install" role="group" aria-label={t("install")}>
        <button onClick={() => go("ios")} title={`${t("install")} · iPhone`} aria-label={`${t("install")} · iPhone`}><Apple /><span>iPhone</span></button>
        <button onClick={() => go("android")} title={`${t("install")} · Android`} aria-label={`${t("install")} · Android`}><Android /><span>Android</span></button>
      </div>
      {guide && <Guide os={guide} onClose={() => setGuide(null)} />}
    </>
  );
}

/** One "Install the app" button for the app's side menu. Hidden once the app runs installed. */
export function InstallSideButton({ icon }: { icon: React.ReactNode }) {
  const { t } = useApp();
  const ins = useInstall();
  const [guide, setGuide] = useState<OS | null>(null);
  if (!ins.ready || ins.installed) return null;
  const go = async () => {
    if (ins.os !== "ios" && (await nativeInstall())) return;
    setGuide(ins.os ?? "android");
  };
  return (
    <>
      <button className="side-btn" onClick={go}>
        {icon}
        <span>{t("install")}</span>
      </button>
      {guide && <Guide os={guide} onClose={() => setGuide(null)} />}
    </>
  );
}
