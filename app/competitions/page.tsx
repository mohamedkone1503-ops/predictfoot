"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useApp } from "@/components/App";
import { CompBadge } from "@/components/Crest";
import { Icon } from "@/components/icons";
import { compLabel } from "@/components/format";
import type { Competition } from "@/lib/types";

export default function Competitions() {
  const { t, locale } = useApp();
  const [list, setList] = useState<Competition[] | null>(null);
  const [q, setQ] = useState("");
  useEffect(() => {
    fetch("/api/competitions/active").then((r) => r.json()).then((j) => setList(j.competitions ?? []), () => setList([]));
  }, []);
  const n = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const f = (list ?? []).filter((c) => n(compLabel(locale, c) + " " + c.country).includes(n(q)));
  const group = (type: Competition["type"], label: string) => {
    const items = f.filter((c) => c.type === type);
    if (!items.length) return null;
    return (
      <>
        <div className="label" style={{ margin: "18px 0 4px" }}>{label}</div>
        {items.map((c) => (
          <Link key={c.id} href={`/competitions/${c.id}`} className="comp-item" style={{ color: "inherit", textDecoration: "none" }}>
            <CompBadge comp={c} />
            <div><b>{c.flag} {compLabel(locale, c)}</b><small>{c.country}</small></div>
            <span className="chev">›</span>
          </Link>
        ))}
      </>
    );
  };
  return (
    <div className="col">
      <header className="page-head"><h1>{t("c_title")}</h1><p>{t("c_sub")}</p><div className="sub">{t("c_ai")}</div></header>
      <div className="search">{Icon.search()}<input placeholder={t("c_search")} value={q} onChange={(e) => setQ(e.target.value)} /></div>
      {!list ? <p className="muted">…</p> : (<>{group("cup", t("cups"))}{group("league", t("leagues"))}</>)}
    </div>
  );
}
