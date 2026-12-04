"use client";
import { useEffect, useRef, useState } from "react";
import { useApp } from "./App";
import { Icon } from "./icons";
import { PLANS } from "@/lib/plans";
import { fallbackAnswer } from "@/lib/chatFallback";
import type { Prediction } from "@/lib/engine";

type Msg = { role: "user" | "assistant"; content: string };
const SUGGEST: Record<string, Record<string, string>> = {
  score: { fr: "Score probable ?", en: "Likely score?", es: "¿Marcador probable?" },
  btts: { fr: "Les deux équipes marquent ?", en: "Both teams score?", es: "¿Ambos marcan?" },
  fav: { fr: "Qui est favori et pourquoi ?", en: "Who's the favourite and why?", es: "¿Quién es favorito y por qué?" },
  form: { fr: "Quelle forme pour chaque équipe ?", en: "How is each team's form?", es: "¿Qué forma tiene cada equipo?" },
};

export function ChatSheet({ P, onClose }: { P: Prediction; onClose(): void }) {
  const app = useApp();
  const { t, locale, user, plan, usage } = app;
  const lim = PLANS[plan].chat;
  const key = `pf_chat_${user?.email ?? "x"}_${P.home.id}_${P.away.id}`;
  const [msgs, setMsgs] = useState<Msg[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(key) ?? "[]");
    } catch {
      return [];
    }
  });
  const [busy, setBusy] = useState(false);
  const [input, setInput] = useState("");
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.scrollTo(0, box.current.scrollHeight);
    try {
      localStorage.setItem(key, JSON.stringify(msgs.slice(-30)));
    } catch {
      /* ignore */
    }
  }, [msgs, key]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", k);
    return () => document.removeEventListener("keydown", k);
  }, [onClose]);

  const send = async (raw: string) => {
    const q = raw.trim();
    if (!q || busy) return;
    if (!user) {
      onClose();
      app.openModal({ kind: "auth", mode: "signup" });
      return;
    }
    if (lim === 0) return;
    if (usage.chat >= lim) {
      setMsgs((m) => [...m, { role: "user", content: q }, { role: "assistant", content: "⏰ " + t("chat_limit") }]);
      return;
    }
    app.bump("chat");
    const history = msgs;
    setMsgs((m) => [...m, { role: "user", content: q }, { role: "assistant", content: "" }]);
    const put = (text: string) => setMsgs((m) => [...m.slice(0, -1), { role: "assistant", content: text }]);
    if (!app.status?.ai) {
      setTimeout(() => put(fallbackAnswer(P, q, locale)), 350);
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ team1Id: P.home.id, team2Id: P.away.id, locale, history, message: q }),
      });
      if (res.status === 403) {
        put("⏰ " + t("chat_limit"));
        if (app.accounts) app.refresh();
        return;
      }
      if (!res.ok || !res.body) throw new Error(String(res.status));
      if (app.accounts) app.syncUsage({ ...usage, chat: usage.chat + 1 });
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let acc = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        acc += dec.decode(value, { stream: true });
        put(acc);
      }
      if (!acc.trim()) put(fallbackAnswer(P, q, locale));
    } catch {
      put(fallbackAnswer(P, q, locale));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="modal-back" style={{ placeItems: "end stretch", padding: 0 }} onClick={onClose} />
      <div className="sheet" role="dialog" aria-modal="true">
        <header>
          <span style={{ width: 36, height: 36, borderRadius: "50%", display: "grid", placeItems: "center", background: "linear-gradient(90deg,var(--accent),var(--accent-2))", color: "#fff" }}>{Icon.chat()}</span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <b>{t("chat_title")}</b>
            <div className="faint" style={{ fontSize: 12 }}>{P.home.name} vs {P.away.name}{app.status?.ai ? ` · ${t("ai_name")}` : ""}</div>
          </div>
          <button className="icon-btn" aria-label={t("close")} onClick={onClose}>×</button>
        </header>
        <div className="msgs" ref={box}>
          <div className="msg a">{t("chat_hello", { m: `${P.home.name} – ${P.away.name}` })}</div>
          {msgs.map((m, i) => (
            <div key={i} className={`msg ${m.role === "user" ? "u" : "a"}`} style={{ whiteSpace: "pre-wrap" }}>{m.content || "…"}</div>
          ))}
          {lim === 0 && (
            <div className="msg a">
              🔒 {t("chat_locked")} <button className="linkbtn" onClick={() => { onClose(); app.openModal({ kind: "plans" }); }}>{t("goPremium")}</button>
            </div>
          )}
          {!msgs.length && lim !== 0 && (
            <div className="suggest">
              {Object.values(SUGGEST).map((s) => (
                <button key={s.fr} onClick={() => send(s[locale])}>{s[locale]}</button>
              ))}
            </div>
          )}
        </div>
        <form onSubmit={(e) => { e.preventDefault(); const v = input; setInput(""); send(v); }}>
          <input placeholder={t("chat_ph")} autoComplete="off" value={input} onChange={(e) => setInput(e.target.value)} maxLength={500} autoFocus />
          <button className="btn primary" disabled={busy}>{t("chat_send")}</button>
        </form>
      </div>
    </>
  );
}
