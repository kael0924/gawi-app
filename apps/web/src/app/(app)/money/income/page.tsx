import type { Metadata } from "next";
import { BillsView } from "@/features/money/bills-view";

export const metadata: Metadata = { title: "Income" };

export default function IncomePage() {
  return <BillsView mode="income" />;
}
