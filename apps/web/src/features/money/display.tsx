import { formatPesos, INSTITUTIONS } from "@gawi/validation";
import { GawiIcon } from "@/components/brand/gawi-icon";
import { cn } from "@/lib/utils";

export const pesos = formatPesos;

/** Tabular figure, right-aligned by the caller; negatives get a real minus sign. */
export function Amount({
  value,
  className,
  sign,
  currency,
}: {
  value: number;
  className?: string;
  sign?: boolean;
  /** Defaults to pesos. */
  currency?: string;
}) {
  return <span className={cn("tabular-nums", className)}>{formatPesos(value, { sign, currency })}</span>;
}

/** Totals in more than one currency, kept apart: "₱12,000.00 · US$350.00". */
export function totalsByCurrency(items: { balance: number; currency: string }[]) {
  const by = new Map<string, number>();
  for (const a of items) by.set(a.currency, (by.get(a.currency) ?? 0) + a.balance);
  return [...by]
    .sort(([a], [b]) => (a === "PHP" ? -1 : b === "PHP" ? 1 : a.localeCompare(b)))
    .map(([c, n]) => formatPesos(n, { currency: c }))
    .join(" · ");
}

/** Two-letter monogram for an institution: labels only, never a logo (PLAN §7). */
/** Logos we ship in /public/institutions (official app icons or marks, shown as published). */
const LOGOS = new Set(
  "atome aub bdo billease bpi chinabank cimb coinsph eastwest gcash ggives gloan gotyme grabpay gsis homecredit kredivo landbank maya mayabank megapeso metrobank mocamoca pagibig pnb psbank rcbc seabank securitybank shopeepay sss tala tonik unionbank uniondigital wise payoneer".split(
    " ",
  ),
);
/** Marks on a transparent background: padded on a white tile so they read in dark mode too. */
const PADDED = new Set(["shopeepay", "unionbank", "seabank", "gloan", "ggives"]);
const SVG = new Set(["unionbank", "gloan", "ggives"]);
/** Lenders shown with their parent app's mark: SPayLater and SLoan live inside Shopee. */
const SHARED: Record<string, string> = { spaylater: "shopeepay", sloan: "shopeepay" };

/**
 * An institution picked for it, or one whose name starts the account's or bill's name: "GCash", "GLoan 2" and
 * "Shopee loan (phone)" all find theirs. The longest name wins, so "Shopee loan" is SLoan, not ShopeePay.
 */
export function logoFor(institutionId: string | null | undefined, name: string) {
  if (institutionId) return institutionId;
  const n = name.trim().toLowerCase();
  let best: { id: string; len: number } | null = null;
  for (const i of INSTITUTIONS)
    for (const w of [i.id, i.name.toLowerCase(), ...i.aliases]) {
      const starts = n === w || (n.startsWith(w) && !/[a-z0-9]/.test(n[w.length]!));
      if (starts && (!best || w.length > best.len)) best = { id: i.id, len: w.length };
    }
  return best?.id ?? null;
}

/** An institution's logo when we have one, otherwise its initials. */
export function Monogram({
  text,
  logo,
  cash,
  className,
}: {
  text?: string | null;
  logo?: string | null;
  /** Cash on hand: Gawi's own peso icon on the habit grid instead of initials. */
  cash?: boolean;
  className?: string;
}) {
  const file = logo ? (SHARED[logo] ?? logo) : null;
  if (file && LOGOS.has(file))
    return (
      <span
        aria-hidden
        className={cn("grid size-8 shrink-0 place-items-center overflow-hidden rounded-md border bg-white", className)}
      >
        {/* biome-ignore lint/performance/noImgElement: tiny static icons, no optimisation needed */}
        <img
          src={`/institutions/${file}.${SVG.has(file) ? "svg" : "png"}`}
          alt=""
          className={cn("size-full", PADDED.has(file) ? "object-contain p-[12%]" : "object-cover")}
        />
      </span>
    );
  if (cash)
    return (
      <span
        aria-hidden
        className={cn(
          "grid size-8 shrink-0 place-items-center rounded-md border bg-muted text-[#26a641] dark:text-[#39d353]",
          className,
        )}
      >
        <GawiIcon name="cash" className="size-[68%]" />
      </span>
    );
  return (
    <span
      aria-hidden
      className={cn(
        "grid size-8 shrink-0 place-items-center rounded-md border bg-muted font-medium tabular-nums text-[10.5px] text-muted-foreground tracking-tight",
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
