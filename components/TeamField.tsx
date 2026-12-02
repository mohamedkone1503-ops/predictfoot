"use client";
import { useEffect, useRef, useState } from "react";
import { Crest } from "./Crest";
import type { Team } from "@/lib/types";

export function TeamField({ id, placeholder, value, onPick }: { id: string; placeholder: string; value: Team | null; onPick(t: Team | null): void }) {
  const [q, setQ] = useState(value?.name ?? "");
  const [items, setItems] = useState<Team[]>([]);
  const [hl, setHl] = useState(-1);
  const seq = useRef(0);
  useEffect(() => setQ(value?.name ?? ""), [value]);
  const search = (v: string) => {
    setQ(v);
    onPick(null);
    const n = ++seq.current;
    if (v.trim().length < 2) {
      setItems([]);
      return;
    }
    setTimeout(async () => {
      if (n !== seq.current) return;
      try {
        const r = await fetch(`/api/teams/search?q=${encodeURIComponent(v)}`);
        const j = await r.json();
        if (n === seq.current) {
          setItems(j.teams ?? []);
          setHl(j.teams?.length ? 0 : -1);
        }
      } catch {
        setItems([]);
      }
    }, 180);
  };
  const choose = (t: Team) => {
    setQ(t.name);
    setItems([]);
    onPick(t);
  };
  return (
    <div className="ac">
      <input
        id={id}
        autoComplete="off"
        placeholder={placeholder}
        value={q}
        className={value ? "set" : ""}
        role="combobox"
        aria-expanded={items.length > 0}
        aria-controls={`${id}-list`}
        onChange={(e) => search(e.target.value)}
        onBlur={() => setTimeout(() => setItems([]), 120)}
        onKeyDown={(e) => {
          if (!items.length) return;
          if (e.key === "ArrowDown") {
            setHl((hl + 1) % items.length);
            e.preventDefault();
          } else if (e.key === "ArrowUp") {
            setHl((hl - 1 + items.length) % items.length);
            e.preventDefault();
          } else if (e.key === "Enter" && hl >= 0) {
            choose(items[hl]);
            e.preventDefault();
          } else if (e.key === "Escape") setItems([]);
        }}
      />
      {items.length > 0 && (
        <ul id={`${id}-list`} role="listbox">
          {items.map((x, i) => (
            <li key={x.id} role="option" aria-selected={i === hl} className={i === hl ? "hl" : ""} onMouseDown={(e) => { e.preventDefault(); choose(x); }}>
              <Crest team={x} size={24} />
              <div>
                <b>{x.name}</b>
                <small>{x.country}</small>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
