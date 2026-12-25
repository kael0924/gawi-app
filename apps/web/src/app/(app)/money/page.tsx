import type { Metadata } from "next";
import { MoneyView } from "@/features/money/money-view";

export const metadata: Metadata = { title: "Money" };

export default function MoneyPage() {
  return <MoneyView />;
}
