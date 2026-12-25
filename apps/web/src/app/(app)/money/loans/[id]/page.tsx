import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { LoanView } from "@/features/money/loan-view";

export const metadata: Metadata = { title: "Loan" };

export default function LoanPage() {
  return (
    <Suspense fallback={<Skeleton className="mx-auto h-[60svh] w-full max-w-5xl rounded-xl" />}>
      <LoanView />
    </Suspense>
  );
}
