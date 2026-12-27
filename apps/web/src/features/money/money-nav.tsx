"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const TABS = [
  { href: "/money", label: "Overview" },
  { href: "/money/transactions", label: "Transactions" },
  { href: "/money/income", label: "Income" },
  { href: "/money/bills", label: "Bills and loans" },
  { href: "/money/budgets", label: "Budgets" },
  { href: "/money/savings", label: "Savings" },
];

/** Page header shared by the Money pages: title, actions, and the section tabs. */
export function MoneyHeader({ title, sub, actions }: { title: string; sub?: ReactNode; actions?: ReactNode }) {
  const path = usePathname();
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-semibold text-2xl tracking-tight">{title}</h1>
          {sub && <p className="text-muted-foreground text-sm">{sub}</p>}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
      <nav aria-label="Money sections" className="-mx-1 flex gap-1 overflow-x-auto border-b px-1">
        {TABS.map((t) => {
          const active = path === t.href || (t.href === "/money/bills" && path.startsWith("/money/loans/"));
          return (
            <Link
              key={t.href}
              href={t.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "-mb-px whitespace-nowrap border-b-2 px-3 py-2 font-medium text-sm transition-colors",
                active
                  ? "border-foreground text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {t.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
