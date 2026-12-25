import { Suspense } from "react";
import { ReviewView } from "@/features/review/review-view";

export default function Page() {
  return (
    <Suspense>
      <ReviewView />
    </Suspense>
  );
}
