"use client";
import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { useWorkspace } from "@/components/shell/workspace-context";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { shortDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useAccounts, useLoan } from "./api";
import { Amount, Bar, pesos } from "./display";
import { PayLoanDialog } from "./plan-dialogs";

/** "Jan 25" this year, "Jan 25, 2027" otherwise, so a far-off date never reads as a past one. */
const dueDate = (d: string) =>
  d.slice(0, 4) === String(new Date().getFullYear())
    ? shortDate(d)
    : new Date(`${d}T00:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

const rate = (bp: number) => `${(bp / 100).toFixed(2).replace(/\.?0+$/, "")}% a year`;

export function LoanView() {
  const { id } = useParams<{ id: string }>();
  const { workspace } = useWorkspace();
  const ws = workspace?.id;
  const q = useLoan(ws, id);
  const hasAccounts = (useAccounts(ws).data?.length ?? 0) > 0;
  const [open, setOpen] = useState(false);
  const l = q.data;
  const back = (
    <Button asChild variant="ghost" size="sm" className="-ml-2 justify-self-start">
      <Link href="/money/bills">
        <ChevronLeft /> Bills and loans
      </Link>
    </Button>
  );
  if (q.isError)
    return (
      <div className="mx-auto grid max-w-md gap-2 py-14 text-center">
        <p className="font-medium">Loan not found</p>
        <Link href="/money/bills" className="text-muted-foreground text-sm underline">
          Back to bills and loans
        </Link>
      </div>
    );
  if (!l) return <Skeleton className="mx-auto h-[60svh] w-full max-w-4xl rounded-xl" />;
  const n = l.schedule.length;
  const status = (r: number) => (r <= l.paidCount ? "paid" : r === l.paidCount + 1 ? "next" : "upcoming");
  return (
    <div className="mx-auto grid w-full min-w-0 max-w-4xl grid-cols-[minmax(0,1fr)] gap-5">
      {back}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-semibold text-2xl tracking-tight">{l.name}</h1>
          <p className="text-muted-foreground text-sm">
            {l.institution ? `${l.institution.name} · ` : ""}
            {pesos(l.principal)} at {rate(l.annualRateBp)} over {n} months
          </p>
        </div>
        {l.next && (
          <Button size="sm" disabled={!hasAccounts} onClick={() => setOpen(true)}>
            Record payment {l.next.n}
          </Button>
        )}
      </div>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {(
          [
            ["Monthly payment", l.payment],
            ["Paid so far", l.paidTotal],
            ["Remaining balance", l.remaining],
            ["Total interest", l.totalInterest],
          ] as const
        ).map(([label, v]) => (
          <Card key={label} className="gap-1 p-4">
            <dt className="text-muted-foreground text-xs">{label}</dt>
            <dd>
              <Amount value={v} className="font-sans font-semibold text-lg" />
            </dd>
          </Card>
        ))}
      </dl>
      <Card className="gap-2 p-4">
        <div className="flex flex-wrap justify-between gap-2 text-sm">
          <span className="font-medium">
            {l.paidCount} of {n} payments made
          </span>
          <span className="text-muted-foreground">Last payment {dueDate(l.lastDue)}</span>
        </div>
        <Bar pct={(l.principalRepaid / l.principal) * 100} />
        <p className="text-muted-foreground text-xs">The bar shows principal repaid, not time passed.</p>
      </Card>
      <Card className="gap-0 p-0">
        <div className="p-4 pb-2">
          <h2 className="font-medium">Payment schedule</h2>
          <p className="text-muted-foreground text-xs">Principal and interest for each payment</p>
        </div>
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full text-sm">
            <thead className="border-y bg-muted/40 text-muted-foreground text-xs">
              <tr>
                <th scope="col" className="px-4 py-2 text-left font-medium">
                  #
                </th>
                <th scope="col" className="px-4 py-2 text-left font-medium">
                  Due
                </th>
                <th scope="col" className="px-4 py-2 text-right font-medium">
                  Payment
                </th>
                <th scope="col" className="px-4 py-2 text-right font-medium">
                  Principal
                </th>
                <th scope="col" className="px-4 py-2 text-right font-medium">
                  Interest
                </th>
                <th scope="col" className="px-4 py-2 text-right font-medium">
                  Balance after
                </th>
                <th scope="col" className="px-4 py-2 text-left font-medium">
                  Status
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {l.schedule.map((r) => {
                const st = status(r.n);
                return (
                  <tr
                    key={r.n}
                    className={cn(st === "next" && "bg-muted/50", st === "paid" && "text-muted-foreground")}
                  >
                    <td className="px-4 py-2 font-mono tabular-nums">{r.n}</td>
                    <td className="px-4 py-2">{dueDate(r.due)}</td>
                    <td className="px-4 py-2 text-right">
                      <Amount value={r.payment} />
                    </td>
                    <td className="px-4 py-2 text-right">
                      <Amount value={r.principal} />
                    </td>
                    <td className="px-4 py-2 text-right">
                      <Amount value={r.interest} />
                    </td>
                    <td className="px-4 py-2 text-right">
                      <Amount value={r.balance} />
                    </td>
                    <td className="px-4 py-2 text-xs">
                      {st === "paid" ? (
                        "Paid"
                      ) : st === "next" ? (
                        <span className="font-medium text-foreground">Next</span>
                      ) : (
                        "Upcoming"
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <ul className="divide-y border-t md:hidden">
          {l.schedule.map((r) => {
            const st = status(r.n);
            return (
              <li key={r.n} className={cn("flex items-center gap-3 px-4 py-2.5", st === "next" && "bg-muted/50")}>
                <span className="w-6 font-mono text-muted-foreground text-xs tabular-nums">{r.n}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm">{dueDate(r.due)}</span>
                  <span className="block truncate text-muted-foreground text-xs">
                    Principal {pesos(r.principal)} · interest {pesos(r.interest)}
                  </span>
                </span>
                <span className="text-right">
                  <Amount value={r.payment} className="text-sm" />
                  <span className="block text-muted-foreground text-xs">
                    {st === "paid" ? "Paid" : st === "next" ? "Next" : "Upcoming"}
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
      </Card>
      {ws && <PayLoanDialog ws={ws} loan={l} open={open} onOpenChange={setOpen} />}
    </div>
  );
}
