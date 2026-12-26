"use client";
// The signed-out pages' one joined card: the form on the left, a habit-square picture on the right that answers
// what you type (small, above the form, on phones). Sign-up, sign-in, the two-step code and password reset all
// use it, so moving between them keeps the same frame.
import { AnimatePresence, motion } from "motion/react";
import type { ReactNode } from "react";
import { GawiIcon } from "@/components/brand/gawi-icon";
import { GawiLockup } from "@/components/brand/gawi-mark";
import { cn } from "@/lib/utils";

export function AuthShell({
  corner,
  art,
  smallArt,
  caption,
  captionKey,
  children,
  footer,
}: {
  /** Top right: the link to the other page. */
  corner: ReactNode;
  art: ReactNode;
  smallArt: ReactNode;
  caption: ReactNode;
  /** Changes when the caption should cross-fade. */
  captionKey: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="relative grid w-full max-w-[1080px] overflow-hidden rounded-2xl border bg-background/85 shadow-[0_24px_60px_-32px_rgba(0,0,0,.25)] backdrop-blur-[2px] lg:grid-cols-[minmax(0,1fr)_440px]">
      <section className="flex min-h-[580px] flex-col p-7 sm:p-12">
        <header className="flex items-center justify-between gap-4">
          <GawiLockup size={28} />
          <p className="text-muted-foreground text-sm">{corner}</p>
        </header>
        <div className="mt-8 lg:hidden">{smallArt}</div>
        <div className="my-auto w-full max-w-[520px] py-8">{children}</div>
        {footer}
      </section>
      <aside className="hidden flex-col items-center justify-center gap-7 border-l bg-muted/40 p-10 lg:flex">
        {art}
        <AnimatePresence mode="wait">
          <motion.p
            key={captionKey}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            className="max-w-[340px] text-balance text-center text-muted-foreground"
          >
            {caption}
          </motion.p>
        </AnimatePresence>
      </aside>
    </div>
  );
}

/** The big heading the signed-out pages share. */
export function AuthHeading({ children }: { children: ReactNode }) {
  return (
    <h1 className="text-balance font-semibold text-[40px] leading-[1.02] tracking-[-0.045em] sm:text-[56px]">
      {children}
    </h1>
  );
}

export const AUTH_INPUT = "h-14 rounded-xl px-4 text-lg md:text-lg";
export const AUTH_PASSWORD = "h-14 rounded-xl [&_input]:px-4 [&_input]:text-lg";
export const AUTH_BUTTON = "h-12 rounded-xl px-6 text-base";

export function AuthError({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="rounded-lg bg-danger-bg px-3 py-2 text-destructive text-sm">
      {children}
    </p>
  );
}

/** The small padlock line under a form: what happens to what you typed. */
export function AuthAssure({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p className={cn("flex items-center gap-2 text-muted-foreground text-xs", className)}>
      <GawiIcon name="lock" className="size-3.5 shrink-0" />
      {children}
    </p>
  );
}
