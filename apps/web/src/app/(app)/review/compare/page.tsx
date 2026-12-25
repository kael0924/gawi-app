import { Suspense } from "react";
import { CompareView } from "@/features/review/compare-view";

export default function Page() {
  return (
    <Suspense>
      <CompareView />
    </Suspense>
  );
}
