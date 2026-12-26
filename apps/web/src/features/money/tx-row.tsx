"use client";
import { formatPesos } from "@gawi/validation";
import { ArrowLeftRight } from "lucide-react";
import { shortDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Tx } from "./api";
import { Amount } from "./display";

const title = (t: Tx) =>
  t.type === "transfer"
    ? t.isCardPayment
      ? `Payment to ${t.toAccount?.name}`
      : "Transfer"
    : t.payee || t.category?.name || (t.type === "income" ? "Income" : "Expense");

/** One transaction. Income is green, expenses stay neutral, transfers are labelled and never look like spending. */
export function TxRow({
  tx,
  today,
  onOpen,
  compact,
  shared,
}: {
  tx: Tx;
  today: string;
  onOpen: () => void;
  compact?: boolean;
  shared?: boolean;
}) {
  const sub =
    tx.type === "transfer"
      ? `${tx.account.name} → ${tx.toAccount?.name ?? ""}`
      : [tx.payee && tx.category?.name, tx.account.name, shared && tx.paidBy && `${tx.paidBy.name} paid`]
          .filter(Boolean)
          .join(" · ");
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none"
      >
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 truncate font-medium text-sm">
            {tx.type === "transfer" && (
              <ArrowLeftRight className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
            )}
            <span className="truncate">{title(tx)}</span>
          </span>
          <span className="block truncate text-muted-foreground text-xs">
            {compact && `${tx.occurredOn === today ? "Today" : shortDate(tx.occurredOn)} · `}
            {sub}
            {tx.note && !compact ? ` · ${tx.note}` : ""}
          </span>
        </span>
        <span className="shrink-0 text-right">
          <Amount
            value={tx.type === "expense" ? -tx.amount : tx.amount}
            sign={tx.type === "income"}
            currency={tx.currency}
            className={cn(
              "text-sm",
              tx.type === "income" && "text-ok",
              tx.type === "transfer" && "text-muted-foreground",
            )}
          />
          {tx.type === "transfer" && (
            <span className="block text-[11px] text-muted-foreground">
              {tx.toAmount && tx.toAccount
                ? `${formatPesos(tx.toAmount, { currency: tx.toAccount.currency })} arrived`
                : tx.isCardPayment
                  ? "Card payment"
                  : "Transfer"}
            </span>
          )}
        </span>
      </button>
    </li>
  );
}
