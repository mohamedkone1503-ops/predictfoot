"use client";
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useApp } from "./App";
import { Icon } from "./icons";
import { PLANS } from "@/lib/plans";
import { ASSISTANT_DOWN_MARK } from "@/lib/assistantMark";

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
  const abort = useRef<AbortController | null>(null);
  const page = usePathname();
  // The match the user opened last (what "ce match" means), when it is from this visit's history.
  const last = app.history[0]?.prediction;
  const match = last ? { home: last.home.name, away: last.away.name } : undefined;
  useEffect(() => () => abort.current?.abort(), []);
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
    const history = msgs.filter((m) => m.content && !m.content.startsWith("⏰") && !m.content.startsWith(ASSISTANT_DOWN_MARK));
    setMsgs((m) => [...m, { role: "user", content: q }, { role: "assistant", content: "" }]);
    const put = (text: string) => setMsgs((m) => [...m.slice(0, -1), { role: "assistant", content: text }]);
    if (!app.status?.ai) {
      setTimeout(() => put(t("as_off")), 300);
      return;
    }
    app.bump("chat");
    setBusy(true);
    const ctl = new AbortController();
    abort.current = ctl;
    let acc = "";
    try {
      let tz: string | undefined;
      try {
        tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      } catch {
        tz = undefined;
      }
      const context = { page, match, favs: app.favs.map((f) => f.name), tz };
      const res = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ locale, history, message: q, context }),
        signal: ctl.signal,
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
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        acc += dec.decode(value, { stream: true });
        put(acc);
      }
      if (!acc.trim()) put(ASSISTANT_DOWN_MARK + t("cc_err"));
    } catch {
      // Stopped by the user: keep what was written so far.
      if (ctl.signal.aborted) put(acc.trim() ? acc : "…");
      else put(ASSISTANT_DOWN_MARK + t("cc_err"));
    } finally {
      abort.current = null;
      setBusy(false);
    }
  };
  const stop = () => abort.current?.abort();
  const go = () => onClose();
  const chips = [...(match ? [t("as_s_match", { m: `${match.home} – ${match.away}` })] : []), t("as_s5"), t("as_s6"), t("as_s1"), t("as_s3"), t("as_s4")].slice(0, 5);
  const lastMsg = msgs[msgs.length - 1];
  const followUps = !busy && lastMsg?.role === "assistant" && lastMsg.content && !lastMsg.content.startsWith("⏰") ? [t("as_f1"), t("as_f2")] : [];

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
          {msgs.map((m, i) => {
            const down = m.role === "assistant" && m.content.includes(ASSISTANT_DOWN_MARK);
            return (
              <div key={i} className={`msg ${m.role === "user" ? "u" : "a"}${down ? " down" : ""}`} style={m.role === "user" ? { whiteSpace: "pre-wrap" } : undefined}>
                {!m.content ? (
                  <span className="typing"><i /><i /><i /></span>
                ) : m.role === "user" ? (
                  m.content
                ) : (
                  <RichText text={m.content.split(ASSISTANT_DOWN_MARK).join("⚠️ ")} onLink={go} />
                )}
              </div>
            );
          })}
          {lim === 0 && user && (
            <div className="msg a">
              🔒 {t("chat_locked")} <button className="linkbtn" onClick={() => { onClose(); app.openModal({ kind: "plans" }); }}>{t("goPremium")}</button>
            </div>
          )}
          {!msgs.length && (lim !== 0 || !user) && (
            <div className="suggest">
              {chips.map((c) => (
                <button key={c} onClick={() => send(c)}>{c}</button>
              ))}
            </div>
          )}
          {followUps.length > 0 && lim !== 0 && (
            <div className="suggest">
              {followUps.map((c) => (
                <button key={c} onClick={() => send(c)}>{c}</button>
              ))}
            </div>
          )}
        </div>
        <form onSubmit={(e) => { e.preventDefault(); const v = input; setInput(""); send(v); }}>
          <input placeholder={t("as_ph")} autoComplete="off" value={input} onChange={(e) => setInput(e.target.value)} maxLength={800} autoFocus />
          {busy ? (
            <button type="button" className="btn" onClick={stop} aria-label={t("as_stop")}>■ {t("as_stop")}</button>
          ) : (
            <button className="btn primary">{t("chat_send")}</button>
          )}
        </form>
      </div>
    </>
  );
}

/** Inline **bold** and [links](/path) inside one line. Only links to the app's own pages. */
function inline(line: string, onLink: () => void): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /\*\*([^*]+)\*\*|\[([^\]]+)\]\((\/[a-z0-9/_?=&-]*)\)/gi;
  let at = 0;
  let k = 0;
  for (let m = re.exec(line); m; m = re.exec(line)) {
    if (m.index > at) out.push(line.slice(at, m.index));
    if (m[1]) out.push(<b key={k++}>{m[1]}</b>);
    else
      out.push(
        <Link key={k++} href={m[3]} onClick={onLink} className="linkbtn">
          {m[2]}
        </Link>,
      );
    at = m.index + m[0].length;
  }
  if (at < line.length) out.push(line.slice(at));
  return out;
}

/** The assistant's answer: paragraphs, "- " lists, bold and in-app links (no HTML is ever injected). */
function RichText({ text, onLink }: { text: string; onLink(): void }) {
  const blocks: ReactNode[] = [];
  let list: string[] = [];
  const flush = () => {
    if (!list.length) return;
    blocks.push(
      <ul key={blocks.length} className="md-list">
        {list.map((l, i) => <li key={i}>{inline(l, onLink)}</li>)}
      </ul>,
    );
    list = [];
  };
  for (const raw of text.split("\n")) {
    const line = raw.trimEnd();
    const item = /^\s*[-•*]\s+(.*)$/.exec(line);
    if (item) {
      list.push(item[1]);
      continue;
    }
    flush();
    if (line.trim()) blocks.push(<p key={blocks.length} className="md-p">{inline(line.replace(/^#+\s*/, ""), onLink)}</p>);
  }
  flush();
  return <>{blocks.map((b, i) => <Fragment key={i}>{b}</Fragment>)}</>;
}
