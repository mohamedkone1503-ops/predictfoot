"use client";
import { useEffect, useState } from "react";

const COLORS = ["#3b82f6", "#38bdf8", "#f5c451", "#eaf0ff", "#6366f1"];

/** A short burst of confetti, shown once per browser session for a given id. */
export function Confetti({ id, count = 70 }: { id: string; count?: number }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches || document.documentElement.classList.contains("lite")) return;
    const key = `pf_confetti_${id}`;
    try { if (sessionStorage.getItem(key)) return; sessionStorage.setItem(key, "1"); } catch { /* storage blocked: still celebrate */ }
    setShow(true);
    const t = setTimeout(() => setShow(false), 4200);
    return () => clearTimeout(t);
  }, [id]);
  if (!show) return null;
  return (
    <div className="confetti" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <i
          key={i}
          style={{
            left: `${(i * 37) % 100}%`,
            background: COLORS[i % COLORS.length],
            animationDelay: `${(i % 14) * 0.08}s`,
            animationDuration: `${2.2 + ((i * 7) % 10) / 6}s`,
            ["--dx" as string]: `${((i * 53) % 120) - 60}px`,
            ["--rot" as string]: `${(i * 97) % 720}deg`,
          }}
        />
      ))}
    </div>
  );
}
