"use client";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Crest } from "./Crest";
import { useApp } from "./App";
import type { Team } from "@/lib/types";

/** `floating`: the suggestion list is drawn above the whole page (used where a parent clips or overlaps it, like the landing hero). */
export function TeamField({ id, placeholder, value, onPick, floating }: { id: string; placeholder: string; value: Team | null; onPick(t: Team | null): void; floating?: boolean }) {
  const [q, setQ] = useState(value?.name ?? "");
  const [items, setItems] = useState<Team[]>([]);
  const [hl, setHl] = useState(-1);
  const seq = useRef(0);
  const { t } = useApp();
  const [none, setNone] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number; width: number } | null>(null);
  const open = items.length > 0 || none;
  useLayoutEffect(() => {
    if (!floating || !open) return;
    const place = () => {
      const r = input.current?.getBoundingClientRect();
      if (r) setPos({ left: r.left, top: r.bottom, width: r.width });
    };
    place();
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [floating, open]);
  useEffect(() => setQ(value?.name ?? ""), [value]);
  const search = (v: string) => {
    setQ(v);
    onPick(null);
    const n = ++seq.current;
    setNone(false);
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
          setNone(!j.teams?.length);
          setHl(j.teams?.length ? 0 : -1);
        }
      } catch {
        setItems([]);
      }
    }, 180);
  };
  const choose = (x: Team) => {
    setQ(x.name);
    setItems([]);
    setNone(false);
    onPick(x);
  };
  const list: ReactNode = (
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
      {!items.length && <li className="none" aria-disabled="true">{t("noTeam")}</li>}
    </ul>
  );
  return (
    <div className="ac">
      <input
        ref={input}
        id={id}
        autoComplete="off"
        placeholder={placeholder}
        value={q}
        className={value ? "set" : ""}
        role="combobox"
        aria-expanded={items.length > 0}
        aria-controls={`${id}-list`}
        onChange={(e) => search(e.target.value)}
        onBlur={() => setTimeout(() => { setItems([]); setNone(false); }, 120)}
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
      {open && (floating ? pos && createPortal(<div className="ac ac-portal" style={pos}>{list}</div>, document.body) : list)}
    </div>
  );
}
