"use client";
import { useApp } from "@/components/App";
import { PlanCards } from "@/components/Modals";

export default function Pricing() {
  const { t, plan, accounts } = useApp();
  return (
    <div className="col wide">
      <header className="page-head">
        <h1>{t("pl_title")}</h1>
        <p>{t("pl_sub")}</p>
        {plan !== "free" && <div className="sub">✅ {t("current")} : {t(plan)}</div>}
      </header>
      <PlanCards />
      <p className="faint" style={{ textAlign: "center", fontSize: 12, marginTop: 16 }}>{!accounts && `${t("demoPay")} · `}{t("disclaimer")}</p>
    </div>
  );
}
