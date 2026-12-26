import type { Metadata } from "next";
import { Suspense } from "react";
import { DetailSkeleton } from "@/components/common/skeletons";
import { LoanView } from "@/features/money/loan-view";

export const metadata: Metadata = { title: "Loan" };

export default function LoanPage() {
  return (
    <Suspense fallback={<DetailSkeleton />}>
      <LoanView />
    </Suspense>
  );
}
