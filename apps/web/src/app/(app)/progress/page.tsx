import { Suspense } from "react";
import { ProgressView } from "@/features/progress/progress-view";

export default function Page() {
  return (
    <Suspense>
      <ProgressView />
    </Suspense>
  );
}
