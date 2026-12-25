import { Suspense } from "react";
import { QuietField } from "@/components/brand/quiet-field";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <main className="relative grid min-h-svh place-items-center overflow-hidden bg-background px-4 py-12">
      <QuietField />
      <div className="relative w-full max-w-[400px] rounded-xl border bg-card p-8 shadow-[0_12px_32px_-12px_rgba(0,0,0,.18)] sm:p-10">
        <Suspense>{children}</Suspense>
      </div>
    </main>
  );
}
