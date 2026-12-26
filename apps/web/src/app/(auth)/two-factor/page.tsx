import type { Metadata } from "next";
import { AuthCard } from "@/components/auth-card";
import { TwoFactorForm } from "@/components/two-factor-form";

export const metadata: Metadata = { title: "Two-step sign-in" };
export default function TwoFactorPage() {
  return (
    <AuthCard>
      <TwoFactorForm />
    </AuthCard>
  );
}
