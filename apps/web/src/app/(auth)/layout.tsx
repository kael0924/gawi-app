import { Suspense } from "react";
import { QuietField } from "@/components/brand/quiet-field";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <main className="relative grid min-h-svh place-items-center overflow-hidden bg-background px-4 py-6 sm:py-12">
      <QuietField />
      <Suspense>{children}</Suspense>
    </main>
  );
}
