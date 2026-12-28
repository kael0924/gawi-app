"use client";
import { MutationCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MotionConfig } from "motion/react";
import { ThemeProvider } from "next-themes";
import { type ReactNode, useState } from "react";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { NoteLockProvider } from "@/features/notes/locked/lock-store";

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(() => {
    // Today shows numbers from every module, so any save anywhere refreshes it.
    const qc: QueryClient = new QueryClient({
      defaultOptions: { queries: { staleTime: 30_000, retry: 1 } },
      mutationCache: new MutationCache({ onSettled: () => qc.invalidateQueries({ queryKey: ["today"] }) }),
    });
    return qc;
  });
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <QueryClientProvider client={client}>
        <NoteLockProvider>
          <TooltipProvider delayDuration={300}>
            {/* Motion follows the device's reduce-motion setting everywhere. */}
            <MotionConfig reducedMotion="user">{children}</MotionConfig>
            <Toaster position="bottom-right" />
          </TooltipProvider>
        </NoteLockProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
