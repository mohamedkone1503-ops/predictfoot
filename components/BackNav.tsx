"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon } from "./icons";

/** The address of the analysis screen once a match is open (the browser/phone back button closes it). */
export const MATCH_VIEW = "/app?vue=match";

// How many in-app pages sit behind the current one in this tab. An installed app (PWA) has no
// browser back button, so ours steps back through them, and falls back to the home page when
// the visitor arrived straight here (shared link, notification, reload of a deep page…).
const KEY = "pf_depth";
const read = () => { try { return Number(sessionStorage.getItem(KEY)) || 0; } catch { return 0; } };
const write = (n: number) => { try { sessionStorage.setItem(KEY, String(Math.max(0, n))); } catch { /* ignore */ } };
let tracking = false;
function track() {
  if (tracking || typeof window === "undefined") return;
  tracking = true;
  const push = window.history.pushState;
  window.history.pushState = function (...args: Parameters<History["pushState"]>) {
    write(read() + 1);
    return push.apply(this, args);
  };
  // Browser / Android back: one page fewer behind us.
  window.addEventListener("popstate", () => write(read() - 1));
}

/** Pages with a back arrow: every app page except the home list (but the open analysis has one). */
export function useBack() {
  const path = usePathname();
  const params = useSearchParams();
  const router = useRouter();
  useEffect(track, []);
  const show = path !== "/app" || params.has("vue");
  const back = () => {
    if (read() > 0) router.back(); // the popstate that follows lowers the count
    else router.replace("/app");
  };
  return { show, back };
}

export function BackButton({ label, variant }: { label: string; variant: "top" | "bar" }) {
  const { show, back } = useBack();
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  if (!show || !ready) return null;
  return variant === "top" ? (
    <button className="icon-btn back-btn" aria-label={label} onClick={back}>
      {Icon.back()}
    </button>
  ) : (
    <div className="back-bar">
      <button className="back-pill" onClick={back}>
        {Icon.back({ size: 16 })}
        <span>{label}</span>
      </button>
    </div>
  );
}
