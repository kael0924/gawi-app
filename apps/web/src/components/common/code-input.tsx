"use client";
import { motion } from "motion/react";
import { useId, useRef } from "react";
import { cn } from "@/lib/utils";

/**
 * A 6-digit code field drawn as six squares. One real input sits on top (transparent), so typing, pasting,
 * the phone's "from Messages/Mail" suggestion (autocomplete="one-time-code") and screen readers all just work.
 * Each digit lands with a small pop and its square turns habit green.
 */
export function CodeInput({
  value,
  onChange,
  length = 6,
  size = "lg",
  disabled,
  invalid,
  autoFocus,
  label = "6-digit code",
}: {
  value: string;
  onChange: (v: string) => void;
  length?: number;
  size?: "md" | "lg";
  disabled?: boolean;
  invalid?: boolean;
  autoFocus?: boolean;
  label?: string;
}) {
  const id = useId();
  const ref = useRef<HTMLInputElement>(null);
  const box = size === "lg" ? "h-16 w-12 text-3xl sm:h-[72px] sm:w-14" : "h-12 w-10 text-xl";
  return (
    <div className="relative inline-flex">
      <div className="flex gap-2 sm:gap-2.5" aria-hidden="true">
        {Array.from({ length }, (_, i) => {
          const d = value[i];
          const current = i === value.length && !disabled;
          return (
            <motion.span
              // biome-ignore lint/suspicious/noArrayIndexKey: fixed positions
              key={i}
              animate={invalid ? { x: [0, -6, 6, -4, 4, 0] } : { x: 0 }}
              transition={{ duration: 0.35 }}
              className={cn(
                "grid place-items-center rounded-xl border bg-card font-semibold tabular-nums transition-colors duration-200",
                box,
                d && "border-habit bg-habit/10",
                current && "border-foreground ring-4 ring-ring/20",
                invalid && "border-destructive bg-danger-bg",
              )}
            >
              {d && (
                <motion.span
                  // biome-ignore lint/suspicious/noArrayIndexKey: re-keyed per digit so each new digit pops
                  key={`${i}-${d}`}
                  initial={{ scale: 0.4, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ type: "spring", stiffness: 600, damping: 22 }}
                >
                  {d}
                </motion.span>
              )}
            </motion.span>
          );
        })}
      </div>
      <input
        ref={ref}
        id={id}
        aria-label={label}
        aria-invalid={invalid || undefined}
        value={value}
        disabled={disabled}
        // biome-ignore lint/a11y/noAutofocus: the code screen exists only to type this
        autoFocus={autoFocus}
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="\d*"
        maxLength={length}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, length))}
        className="absolute inset-0 h-full w-full cursor-text rounded-xl bg-transparent text-transparent caret-transparent outline-none selection:bg-transparent"
      />
    </div>
  );
}
