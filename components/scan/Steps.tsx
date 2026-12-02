"use client";
import { useEffect, useState } from "react";
import type { ScanKey, ScanT } from "./strings";

export const READ_STEPS: ScanKey[] = ["s_read", "s_identify"];
export const ANALYZE_STEPS: ScanKey[] = ["s_stats", "s_legs", "s_verdict"];

/**
 * Shows what PredictFoot is doing. Steps advance while the request runs; the last one
 * stays in progress until the server really answers (nothing is shown as done before that).
 */
export function Steps({ steps, done, t, preview }: { steps: ScanKey[]; done: boolean; t: ScanT; preview?: string | null }) {
  const [at, setAt] = useState(0);
  useEffect(() => {
    setAt(0);
    const id = setInterval(() => setAt((a) => Math.min(a + 1, steps.length - 1)), 1800);
    return () => clearInterval(id);
  }, [steps]);
  const cur = done ? steps.length : at;
  return (
    <section className="card sc-steps" aria-live="polite">
      {preview && (
        <div className="sc-scanimg" aria-hidden="true">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={preview} alt="" />
          <i className="sc-beam" />
        </div>
      )}
      <ol>
        {steps.map((k, i) => (
          <li key={k} className={i < cur ? "done" : i === cur ? "now" : ""}>
            <span className="sc-dot">{i < cur ? "✓" : i + 1}</span>
            {t(k)}
          </li>
        ))}
      </ol>
    </section>
  );
}
