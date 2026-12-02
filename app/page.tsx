import { Suspense } from "react";
import { AnalyzeView } from "@/components/AnalyzeView";

export default function Page() {
  return (
    <Suspense>
      <AnalyzeView />
    </Suspense>
  );
}
