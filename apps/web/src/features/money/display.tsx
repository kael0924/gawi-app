import { formatPesos } from "@gawi/validation";
import { cn } from "@/lib/utils";

export const pesos = formatPesos;

/** Tabular figure, right-aligned by the caller; negatives get a real minus sign. */
export function Amount({ value, className, sign }: { value: number; className?: string; sign?: boolean }) {
  return <span className={cn("font-mono tabular-nums", className)}>{formatPesos(value, { sign })}</span>;
}

/** Two-letter monogram for an institution: labels only, never a logo (PLAN §7). */
export function Monogram({ text, className }: { text?: string | null; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "grid size-8 shrink-0 place-items-center rounded-md border bg-muted font-medium font-mono text-[10.5px] text-muted-foreground tracking-tight",
        className,
      )}
    >
      {(text ?? "").slice(0, 3) || "··"}
    </span>
  );
}

/** A plain bar; `over` turns it red, and the caller always says the number in words too. */
export function Bar({ pct, over, muted }: { pct: number; over?: boolean; muted?: boolean }) {
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
      <div
        className={cn("h-full rounded-full", over ? "bg-destructive" : muted ? "bg-muted-foreground/40" : "bg-money")}
        style={{ width: `${Math.max(0, Math.min(100, pct))}%` }}
      />
    </div>
  );
}

export const monthName = (ym: string, opts: { year?: boolean } = {}) =>
  new Date(`${ym}-01T00:00:00`).toLocaleDateString("en-US", {
    month: "long",
    ...(opts.year ? { year: "numeric" } : {}),
  });

export const shiftMonth = (ym: string, n: number) => {
  const [y, mo] = ym.split("-").map(Number) as [number, number];
  const d = new Date(y, mo - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

export const ACCOUNT_GROUPS = [
  { label: "Cash and e-wallets", kinds: ["cash", "ewallet"] },
  { label: "Banks and savings", kinds: ["bank", "savings"] },
  { label: "Credit and loans", kinds: ["credit_card", "bnpl", "loan"] },
  { label: "Other", kinds: ["other"] },
] as const;
