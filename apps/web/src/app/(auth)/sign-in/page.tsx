import type { Metadata } from "next";
import { AuthCard } from "@/components/auth-card";
import { AuthForm } from "@/components/auth-form";

export const metadata: Metadata = { title: "Sign in" };
export default function SignInPage() {
  return (
    <AuthCard>
      <AuthForm mode="sign-in" />
    </AuthCard>
  );
}
