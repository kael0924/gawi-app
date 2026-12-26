import type { ReactNode } from "react";

/** The floating card the signed-out pages sit in, over the quiet field. */
export function AuthCard({ children }: { children: ReactNode }) {
  return (
    <div className="relative w-full max-w-[400px] rounded-xl border bg-card p-8 shadow-[0_12px_32px_-12px_rgba(0,0,0,.18)] sm:p-10">
      {children}
    </div>
  );
}
