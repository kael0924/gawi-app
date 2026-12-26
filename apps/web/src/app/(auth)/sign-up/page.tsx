import type { Metadata } from "next";
import { SignUpFlow } from "@/components/sign-up-flow";

export const metadata: Metadata = { title: "Create account" };
export default function SignUpPage() {
  return <SignUpFlow />;
}
