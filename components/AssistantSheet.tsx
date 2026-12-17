"use client";
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useApp } from "./App";
import { Icon } from "./icons";
import { PLANS } from "@/lib/plans";
import { ASSISTANT_DOWN_MARK, splitMarks, type ComboCard } from "@/lib/assistantMark";
import { parisDay } from "@/lib/betlog";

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
  // What the user asked the assistant to remember, kept in this browser.
  const notesKey = `pf_ai_notes_${user?.email ?? "x"}`;
  const readNotes = (): string[] => {
    try {
      return JSON.parse(localStorage.getItem(notesKey) ?? "[]");
    } catch {
      return [];
    }
  };
  const saveNotes = (add: string[]) => {
    if (!add.length) return;
    const all = [...readNotes().filter((n) => !add.includes(n)), ...add].slice(-8);
    try {
      localStorage.setItem(notesKey, JSON.stringify(all));
    } catch {
      /* ignore */
    }
  };
  // Competitions the user follows most: from the matches they analysed.
  const leagues = (() => {
    const n = new Map<string, number>();
    for (const h of app.history) if (h.comp?.name) n.set(h.comp.name, (n.get(h.comp.name) ?? 0) + 1);
    return [...n.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k]) => k);
  })();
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
    const history = msgs
      .filter((m) => m.content && !m.content.startsWith("⏰") && !m.content.startsWith(ASSISTANT_DOWN_MARK))
      .map((m) => ({ ...m, content: splitMarks(m.content).text || "…" }));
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
      const context = { page, match, favs: app.favs.map((f) => f.name), leagues, notes: readNotes(), tz };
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
      saveNotes(splitMarks(acc).notes);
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
                  <Answer raw={m.content} onLink={go} />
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

/** One answer: its text, the combos built for the user, and what was noted about them. */
function Answer({ raw, onLink }: { raw: string; onLink(): void }) {
  const { t } = useApp();
  const { text, cards, notes } = splitMarks(raw);
  return (
    <>
      {cards.map((c, i) => <ComboCardView key={i} c={c} />)}
      {text ? <RichText text={text.split(ASSISTANT_DOWN_MARK).join("⚠️ ")} onLink={onLink} /> : !cards.length && <span className="typing"><i /><i /><i /></span>}
      {notes.map((n, i) => <div key={i} className="as-note">📝 {t("as_noted")} {n}</div>)}
    </>
  );
}

/** A combo the assistant built: each pick, its chance and odds, and "Ajouter au carnet". */
function ComboCardView({ c }: { c: ComboCard }) {
  const app = useApp();
  const { t, locale } = app;
  const [stake, setStake] = useState("");
  const [odds, setOdds] = useState(c.odds.toFixed(2));
  const [state, setState] = useState<"idle" | "busy" | "done" | "err">("idle");
  const pc = (p: number) => (p < 0.1 ? (p * 100).toFixed(1) : Math.round(p * 100)) + "%";
  const add = async () => {
    const s = Number(stake.replace(",", "."));
    const o = Number(odds.replace(",", "."));
    if (!(s > 0) || !(o >= 1)) return setState("err");
    setState("busy");
    const bet = { label: c.label, stake: s, odds: +o.toFixed(2), placed_on: parisDay(), bookmaker: null };
    try {
      if (app.accounts) {
        const r = await fetch("/api/bets", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(bet) });
        if (!r.ok) throw new Error(String(r.status));
      } else {
        // Demo mode: the bet log lives in this browser (same place as the Carnet page).
        const key = `pf_betlog_${app.user?.email ?? "x"}`;
        const log = JSON.parse(localStorage.getItem(key) ?? "null") ?? { bets: [], budget: null, currency: "EUR" };
        log.bets = [{ ...bet, id: crypto.randomUUID(), status: "pending" }, ...(log.bets ?? [])];
        localStorage.setItem(key, JSON.stringify(log));
      }
      setState("done");
      app.toast(t("as_added"));
    } catch {
      setState("err");
    }
  };
  return (
    <div className="as-combo">
      <div className="as-combo-head">
        <b>{t("as_combo_title", { n: c.legs.length })}</b>
        <span>
          {t(c.oddsReal ? "as_odds_real" : "as_odds_est")} <b>{c.odds.toLocaleString(locale, { maximumFractionDigits: 2 })}</b> · {t("as_chance")} <b>{pc(c.p)}</b>
        </span>
      </div>
      <ol>
        {c.legs.map((l, i) => (
          <li key={i}>
            <div className="as-leg-pick">{l.pick}</div>
            <div className="faint">{l.match} · {l.kickoff}</div>
            <div className="as-leg-num">{pc(l.p)} · {l.real ? "" : "≈"}{l.odds.toFixed(2)}</div>
          </li>
        ))}
      </ol>
      {!c.oddsReal && <div className="faint as-combo-note">{t("as_odds_note")}</div>}
      {state === "done" ? (
        <div className="as-combo-done">✓ {t("as_added")} · <Link href="/carnet" className="linkbtn">{t("as_open_carnet")}</Link></div>
      ) : (
        <div className="as-combo-add">
          <input inputMode="decimal" placeholder={t("as_stake")} value={stake} onChange={(e) => { setStake(e.target.value); setState("idle"); }} aria-label={t("as_stake")} />
          <input inputMode="decimal" value={odds} onChange={(e) => { setOdds(e.target.value); setState("idle"); }} aria-label={t("as_your_odds")} title={t("as_your_odds")} />
          <button type="button" className="btn primary" disabled={state === "busy"} onClick={add}>{t("as_add")}</button>
        </div>
      )}
      {state === "err" && <div className="as-combo-err">{t("as_add_err")}</div>}
    </div>
  );
}
