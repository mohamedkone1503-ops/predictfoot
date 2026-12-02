"use client";
import { useState } from "react";
import { useApp } from "./App";
import { encodeCombo, refCode, type SharedCombo } from "@/lib/share";

/** Shares a combo: the card as a picture where the phone allows it, else a WhatsApp link with its preview. */
export function ShareButton({ combo, compact }: { combo: SharedCombo; compact?: boolean }) {
  const app = useApp();
  const { t, user } = app;
  const [busy, setBusy] = useState(false);
  const d = encodeCombo(combo);
  const link = () => `${location.origin}/s/${d}${user ? `?ref=${refCode(user.email)}` : ""}`;
  const text = () => t("sh_text", { n: combo.legs.length, p: combo.p < 10 ? combo.p.toFixed(1) : Math.round(combo.p) });

  const share = async () => {
    if (busy) return;
    setBusy(true);
    const url = link();
    try {
      // Phones that can share files get the card itself (WhatsApp shows it as a photo).
      if (navigator.canShare) {
        const blob = await fetch(`/api/share/card?d=${d}&s=sq`).then((r) => (r.ok ? r.blob() : null));
        const file = blob ? new File([blob], "predictfoot-combine.png", { type: "image/png" }) : null;
        if (file && navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file], text: `${text()}\n${url}` });
          return;
        }
      }
      window.open(`https://wa.me/?text=${encodeURIComponent(`${text()}\n${url}`)}`, "_blank", "noopener");
    } catch (e) {
      if ((e as Error)?.name !== "AbortError") window.open(`https://wa.me/?text=${encodeURIComponent(`${text()}\n${url}`)}`, "_blank", "noopener");
    } finally {
      setBusy(false);
    }
  };

  const copy = () => {
    const done = () => app.toast(t("copied"));
    try { navigator.clipboard.writeText(link()).then(done, done); } catch { done(); }
  };

  return (
    <div className={`share-row ${compact ? "compact" : ""}`}>
      <button className="btn wa" onClick={share} disabled={busy}>
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2c-1.5 0-3-.4-4.3-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.4.1-.6.3-.2.2-.8.8-.8 2s.8 2.3.9 2.5c.1.2 1.6 2.5 4 3.5 1.5.6 2.1.7 2.8.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.2-.2-.4-.3z"/></svg>
        {busy ? "…" : t("sh_wa")}
      </button>
      {!compact && <button className="btn" onClick={copy}>🔗 {t("sh_copy")}</button>}
    </div>
  );
}
