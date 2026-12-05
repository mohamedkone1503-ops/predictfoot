"use client";
// Client state: locale, account, plan, quotas, favourites, analysis history, toasts and modals.
// With Supabase configured, the account, plan and quotas come from the server (/api/me);
// otherwise a local demo account is kept in the browser. Persisted in localStorage with try/catch.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { fill, type Dict, type Locale, isLocale } from "@/lib/locale";
import fr from "@/lib/dict/fr.json";
import { PLANS, type PlanId } from "@/lib/plans";
import type { Prediction } from "@/lib/engine";
import type { Analysis } from "@/lib/narrative";
import type { Reliability } from "@/lib/reliability";
import type { Competition, Team } from "@/lib/types";
import { accountsConfigured, supabase } from "@/lib/supabase/lazy";

export interface User {
  email: string;
  name: string;
  plan: PlanId;
  since: string;
  /** End of the paid period (real accounts). */
  planUntil?: string | null;
  discount?: boolean;
  admin?: boolean;
}
export interface HistoryItem {
  prediction: Prediction;
  analysis: Analysis;
  comp: Competition | null;
  full: boolean;
  /** Reliability index of the match (subscribers only). */
  rel?: Reliability | null;
}
type Usage = { day: string; used: number; chat: number };
type Modal = null | { kind: "auth"; mode: "login" | "signup" } | { kind: "plans" };

const store = {
  get<T>(k: string, d: T): T {
    try {
      const v = localStorage.getItem("pf_" + k);
      return v == null ? d : (JSON.parse(v) as T);
    } catch {
      return d;
    }
  },
  set(k: string, v: unknown) {
    try {
      localStorage.setItem("pf_" + k, JSON.stringify(v));
    } catch {
      /* storage unavailable: keep in memory */
    }
  },
};
const today = () => new Date().toISOString().slice(0, 10);

interface Ctx {
  ready: boolean;
  locale: Locale;
  setLocale(l: Locale): void;
  t(k: string, v?: Record<string, string | number>): string;
  user: User | null;
  /** Real accounts (Supabase) are on. */
  accounts: boolean;
  /** Reload the account, plan and usage from the server. */
  refresh(): Promise<void>;
  /** Usage as counted by the server after an analysis or a chat message. */
  syncUsage(u: Usage): void;
  login(email: string, name?: string): void;
  logout(): void;
  updateUser(p: Partial<User>): void;
  plan: PlanId;
  usage: Usage;
  canFull(ignoreQuota?: boolean): boolean;
  bump(f: "used" | "chat"): void;
  favs: Team[];
  isFav(id: string): boolean;
  toggleFav(t: Team): void;
  history: HistoryItem[];
  pushHistory(h: HistoryItem): void;
  clearHistory(): void;
  toast(msg: string): void;
  modal: Modal;
  openModal(m: Modal): void;
  status: { provider: string; ai: boolean } | null;
}
const C = createContext<Ctx | null>(null);
export const useApp = () => {
  const c = useContext(C);
  if (!c) throw new Error("useApp outside provider");
  return c;
};

export function AppProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [locale, setLocaleS] = useState<Locale>("fr");
  const [user, setUser] = useState<User | null>(null);
  const [usage, setUsage] = useState<Usage>({ day: today(), used: 0, chat: 0 });
  const [favs, setFavs] = useState<Team[]>([]);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [toasts, setToasts] = useState<{ id: number; msg: string }[]>([]);
  const [modal, openModal] = useState<Modal>(null);
  const [status, setStatus] = useState<Ctx["status"]>(null);

  const accounts = useMemo(() => typeof window !== "undefined" && accountsConfigured(), []);
  // French ships with every page; English or Spanish is downloaded only for those who use it.
  const [dict, setDict] = useState<Dict>(fr);

  /** Shows the app in `l` once its texts are here (French stays on screen meanwhile). */
  const switchLocale = useCallback((l: Locale) => {
    if (l === "fr") {
      setDict(fr);
      setLocaleS("fr");
      return;
    }
    (l === "en" ? import("@/lib/dict/en.json") : import("@/lib/dict/es.json")).then(
      (m) => {
        setDict(m.default as Dict);
        setLocaleS(l);
      },
      () => {},
    );
  }, []);

  const loadLocal = useCallback((email: string) => {
    setFavs(store.get(`fav_${email}`, []));
    setHistory(store.get(`hist_${email}`, []));
  }, []);
  const refresh = useCallback(async () => {
    if (!accounts) return;
    const j = await fetch("/api/me", { cache: "no-store" }).then((r) => r.json()).catch(() => null);
    const u = j?.user as (User & { usage: Usage }) | null | undefined;
    if (u) {
      setUser({ email: u.email, name: u.name, plan: u.plan, since: u.since, planUntil: u.planUntil ?? null, admin: u.admin === true });
      setUsage(u.usage);
      loadLocal(u.email);
    } else {
      setUser(null);
      setFavs([]);
      setHistory([]);
    }
  }, [accounts, loadLocal]);

  useEffect(() => {
    if (!accounts) return;
    refresh().finally(() => setReady(true));
    // The account library comes after the page is usable: it keeps the session fresh.
    let stop = false;
    let unsub = () => {};
    const load = () =>
      supabase().then((sb) => {
        if (!sb || stop) return;
        const { data } = sb.auth.onAuthStateChange((event: string) => {
          if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED") refresh();
        });
        unsub = () => data.subscription.unsubscribe();
      }, () => {});
    const w = window as Window & { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number };
    if (w.requestIdleCallback) w.requestIdleCallback(load, { timeout: 4000 });
    else setTimeout(load, 2000);
    return () => {
      stop = true;
      unsub();
    };
  }, [accounts, refresh]);

  useEffect(() => {
    const l = store.get<string>("lang", (navigator.language || "fr").slice(0, 2));
    switchLocale(isLocale(l) ? l : "fr");
    if (accounts) {
      fetch("/api/status").then((r) => r.json()).then(setStatus, () => setStatus(null));
      return;
    }
    const u = store.get<User | null>("user", null);
    setUser(u);
    if (u) {
      const us = store.get<Usage>(`usage_${u.email}`, { day: today(), used: 0, chat: 0 });
      setUsage(us.day === today() ? us : { day: today(), used: 0, chat: 0 });
      setFavs(store.get(`fav_${u.email}`, []));
      setHistory(store.get(`hist_${u.email}`, []));
    }
    setReady(true);
    fetch("/api/status").then((r) => r.json()).then(setStatus, () => setStatus(null));
  }, []);
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const t = useCallback((k: string, v?: Record<string, string | number>) => fill(dict, fr, k, v), [dict]);
  const toast = useCallback((msg: string) => {
    const id = Date.now() + Math.random();
    setToasts((x) => [...x, { id, msg }]);
    setTimeout(() => setToasts((x) => x.filter((y) => y.id !== id)), 3800);
  }, []);

  // Back from an e-mail link (/auth/callback): say whether it worked, then clean the address bar.
  useEffect(() => {
    if (!ready || !accounts) return;
    const url = new URL(window.location.href);
    const r = url.searchParams.get("auth");
    if (r !== "ok" && r !== "error") return;
    url.searchParams.delete("auth");
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
    if (r === "ok") toast(t("au_linkOk"));
    else {
      toast(t("au_linkErr"));
      if (!user) openModal({ kind: "auth", mode: "login" });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, accounts]);

  const value = useMemo<Ctx>(() => {
    const plan: PlanId = user?.plan ?? "free";
    const saveUser = (u: User | null) => {
      setUser(u);
      store.set("user", u);
    };
    return {
      ready,
      locale,
      setLocale(l) {
        switchLocale(l);
        store.set("lang", l);
      },
      t,
      user,
      accounts,
      refresh,
      syncUsage: (u) => setUsage(u),
      login(email, name) {
        const all = store.get<Record<string, User>>("users", {});
        const u = all[email] ?? { email, name: name || email.split("@")[0], plan: "free" as PlanId, since: new Date().toISOString() };
        all[email] = u;
        store.set("users", all);
        saveUser(u);
        const us = store.get<Usage>(`usage_${email}`, { day: today(), used: 0, chat: 0 });
        setUsage(us.day === today() ? us : { day: today(), used: 0, chat: 0 });
        setFavs(store.get(`fav_${email}`, []));
        setHistory(store.get(`hist_${email}`, []));
      },
      logout() {
        if (accounts) {
          supabase()
            .then((sb) => sb?.auth.signOut())
            .catch(() => {})
            .finally(() => refresh());
          return;
        }
        saveUser(null);
        setFavs([]);
        setHistory([]);
      },
      updateUser(p) {
        if (!user) return;
        if (accounts) {
          // Only the name can be changed by the user; the plan comes from payments.
          if (p.name) fetch("/api/me", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: p.name }) }).then(() => refresh());
          return;
        }
        const u = { ...user, ...p };
        const all = store.get<Record<string, User>>("users", {});
        if (p.email && p.email !== user.email) delete all[user.email];
        all[u.email] = u;
        store.set("users", all);
        saveUser(u);
      },
      plan,
      usage,
      canFull(ignoreQuota?: boolean) {
        const P = PLANS[plan];
        // With real accounts the server decides and answers with "full".
        return !!user && P.full && (ignoreQuota || usage.used < P.daily);
      },
      bump(f) {
        if (!user || accounts) return; // real accounts: counted by the server
        const u = { ...usage, day: today(), [f]: usage[f] + 1 };
        setUsage(u);
        store.set(`usage_${user.email}`, u);
      },
      favs,
      isFav: (id) => favs.some((f) => f.id === id),
      toggleFav(team) {
        if (!user) {
          openModal({ kind: "auth", mode: "signup" });
          return;
        }
        const on = favs.some((f) => f.id === team.id);
        const next = on ? favs.filter((f) => f.id !== team.id) : [...favs, team];
        setFavs(next);
        store.set(`fav_${user.email}`, next);
        toast(t(on ? "favRemoved" : "favAdded", { t: team.name }));
      },
      history,
      pushHistory(h) {
        if (!user) return;
        const next = [h, ...history.filter((x) => !(x.prediction.home.id === h.prediction.home.id && x.prediction.away.id === h.prediction.away.id))].slice(0, 60);
        setHistory(next);
        store.set(`hist_${user.email}`, next);
      },
      clearHistory() {
        if (!user) return;
        setHistory([]);
        store.set(`hist_${user.email}`, []);
      },
      toast,
      modal,
      openModal,
      status,
    };
  }, [ready, locale, t, user, usage, favs, history, toast, modal, status, accounts, refresh]);

  return (
    <C.Provider value={value}>
      {children}
      <div className="toast-wrap" aria-live="polite">
        {toasts.map((x) => (
          <div key={x.id} className="toast">
            {x.msg}
          </div>
        ))}
      </div>
    </C.Provider>
  );
}
