import type { Metadata } from "next";
import { TwoFactorForm } from "@/components/two-factor-form";

export const metadata: Metadata = { title: "Two-step sign-in" };
export default function TwoFactorPage() {
  return <TwoFactorForm />;
}
