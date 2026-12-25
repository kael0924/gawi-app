import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { TransactionsView } from "@/features/money/transactions-view";

export const metadata: Metadata = { title: "Transactions" };

export default function TransactionsPage() {
  return (
    <Suspense fallback={<Skeleton className="mx-auto h-[60svh] w-full max-w-5xl rounded-xl" />}>
      <TransactionsView />
    </Suspense>
  );
}
