"use client";
import { useEffect, useRef, useState } from "react";
import { useApp } from "./App";
import { Icon } from "./icons";
import { PLANS } from "@/lib/plans";

type Msg = { role: "user" | "assistant"; content: string };

/** The assistant on every page: any football question, scenarios, scorers, combos. */
export function AssistantSheet({ onClose }: { onClose(): void }) {
  const app = useApp();
  const { t, locale, user, plan, usage } = app;
  const lim = PLANS[plan].chat;
  const key = `pf_assistant_${user?.email ?? "x"}`;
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
    const history = msgs.filter((m) => m.content && !m.content.startsWith("⏰"));
    setMsgs((m) => [...m, { role: "user", content: q }, { role: "assistant", content: "" }]);
    const put = (text: string) => setMsgs((m) => [...m.slice(0, -1), { role: "assistant", content: text }]);
    if (!app.status?.ai) {
      setTimeout(() => put(t("as_off")), 300);
      return;
    }
    app.bump("chat");
    setBusy(true);
    try {
      const res = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ locale, history, message: q }),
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
      if (!acc.trim()) put(t("cc_err"));
    } catch {
      put(t("cc_err"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="modal-back" style={{ placeItems: "end stretch", padding: 0 }} onClick={onClose} />
      <div className="sheet" role="dialog" aria-modal="true" aria-label={t("as_title")}>
        <header>
          <span className="ai-orb">{Icon.spark()}</span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <b>{t("as_title")}</b>
            <div className="faint" style={{ fontSize: 12 }}>{app.status?.ai ? t("ai_name") : ""}</div>
          </div>
          {msgs.length > 0 && (
            <button className="linkbtn" style={{ fontSize: 12 }} onClick={() => setMsgs([])}>↺</button>
          )}
          <button className="icon-btn" aria-label={t("close")} onClick={onClose}>×</button>
        </header>
        <div className="msgs" ref={box}>
          <div className="msg a">{t("as_hello")}</div>
          {msgs.map((m, i) => (
            <div key={i} className={`msg ${m.role === "user" ? "u" : "a"}`} style={{ whiteSpace: "pre-wrap" }}>
              {m.content || <span className="typing"><i /><i /><i /></span>}
            </div>
          ))}
          {lim === 0 && user && (
            <div className="msg a">
              🔒 {t("chat_locked")} <button className="linkbtn" onClick={() => { onClose(); app.openModal({ kind: "plans" }); }}>{t("goPremium")}</button>
            </div>
          )}
          {!msgs.length && (lim !== 0 || !user) && (
            <div className="suggest">
              {["as_s1", "as_s2", "as_s3", "as_s4"].map((k) => (
                <button key={k} onClick={() => send(t(k))}>{t(k)}</button>
              ))}
            </div>
          )}
        </div>
        <form onSubmit={(e) => { e.preventDefault(); const v = input; setInput(""); send(v); }}>
          <input placeholder={t("as_ph")} autoComplete="off" value={input} onChange={(e) => setInput(e.target.value)} maxLength={800} autoFocus />
          <button className="btn primary" disabled={busy}>{t("chat_send")}</button>
        </form>
      </div>
    </>
  );
}
