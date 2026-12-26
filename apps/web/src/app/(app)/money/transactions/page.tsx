import type { Metadata } from "next";
import { Suspense } from "react";
import { TransactionsSkeleton } from "@/components/common/skeletons";
import { TransactionsView } from "@/features/money/transactions-view";

export const metadata: Metadata = { title: "Transactions" };

export default function TransactionsPage() {
  return (
    <Suspense fallback={<TransactionsSkeleton />}>
      <TransactionsView />
    </Suspense>
  );
}
