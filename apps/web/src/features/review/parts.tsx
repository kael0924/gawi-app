"use client";
import { Minus, TrendingDown, TrendingUp } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { VERDICT_TEXT } from "./format";

type V = keyof typeof VERDICT_TEXT;

/** Good / Worse / Same / No data in words, with colour only as a second signal. */
export function VerdictChip({ v, change }: { v: V | null; change?: number | null }) {
  if (!v) return null;
  const Icon = v === "same" || v === "nodata" ? Minus : (change ?? 0) < 0 ? TrendingDown : TrendingUp;
  return (
    <Badge
      variant="outline"
      className={cn(
        "gap-1",
        v === "good" && "border-[var(--ok)] text-[var(--ok)]",
        v === "worse" && "border-[var(--warn)] text-[var(--warn)]",
        (v === "same" || v === "nodata") && "text-muted-foreground",
      )}
    >
      <Icon className="size-3" />
      {VERDICT_TEXT[v]}
    </Badge>
  );
}

export function HBar({ pct, color = "var(--foreground)", label }: { pct: number; color?: string; label?: string }) {
  const fill = (
    <span
      className="block h-full rounded-full"
      style={{ width: `${Math.max(0, Math.min(100, pct))}%`, background: color }}
    />
  );
  return label ? (
    <span className="block h-1.5 overflow-hidden rounded-full bg-muted" role="img" aria-label={label}>
      {fill}
    </span>
  ) : (
    <span className="block h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
      {fill}
    </span>
  );
}
