import type { Metadata } from "next";
import { BillsView } from "@/features/money/bills-view";

export const metadata: Metadata = { title: "Bills and loans" };

export default function BillsPage() {
  return <BillsView />;
}
