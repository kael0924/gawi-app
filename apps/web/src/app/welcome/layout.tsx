import type { ReactNode } from "react";
import { QuietField } from "@/components/brand/quiet-field";

export const metadata = { title: "Welcome" };

/** Onboarding sits outside the app shell, on the same quiet field as sign-up, so it reads as one journey. */
export default function WelcomeLayout({ children }: { children: ReactNode }) {
  return (
    <main className="relative grid min-h-svh place-items-center overflow-hidden bg-background px-4 py-12">
      <QuietField />
      {children}
    </main>
  );
}
