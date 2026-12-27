"use client";
import type { QuickLogDraft } from "@gawi/validation";
import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { GawiIcon } from "@/components/brand/gawi-icon";
import { ResponsiveDialog } from "@/components/common/responsive-dialog";
import { AddFoodDialog } from "@/features/food/add-food-dialog";
import { useAccounts } from "@/features/money/api";
import { CASH, TxDialog } from "@/features/money/tx-dialog";
import { type TrackerCard, useTrackers } from "@/features/trackers/api";
import { colorOf, fmt } from "@/features/trackers/display";
import { LogDialog } from "@/features/trackers/log-dialog";
import { addDaysLocal } from "@/lib/format";
import { useToday } from "@/lib/use-today";
import { QuickLogInput } from "./quick-log-input";
import { useWorkspace } from "./workspace-context";

const EVENT = "gawi:quick-log";
/** Opens Quick log from anywhere (header button, tab bar, Today). */
export const openQuickLog = () => window.dispatchEvent(new Event(EVENT));

type Draft = Exclude<QuickLogDraft, { kind: "task" | "unknown" }>;
type Open =
  | "menu"
  | "food"
  | "expense"
  | { tracker: TrackerCard; prefill?: { value: number | null; date?: string } }
  | { draft: Extract<Draft, { kind: "money" | "food" }> }
  | null;

/** One place to log anything: a tracker, food, an expense; tasks and diary are a tap away. */
export function QuickLog() {
  const { workspace } = useWorkspace();
  const ws = workspace?.id;
  const personal = workspace?.kind === "personal";
  const canWrite = workspace?.role !== "viewer";
  const today = useToday();
  const [open, setOpen] = useState<Open>(null);
  const trackersQ = useTrackers(ws, personal && open === "menu");
  const trackers = trackersQ.data ?? [];
  useEffect(() => {
    const on = () => setOpen("menu");
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);
  if (!ws) return null;
  const close = () => setOpen(null);
  const dayOf = (daysAgo: number) => (today && daysAgo ? addDaysLocal(today, -daysAgo) : undefined);
  const openDraft = (d: Draft) => {
    if (d.kind === "tracker") {
      const t = trackers.find((x) => x.id === d.trackerId);
      if (t) setOpen({ tracker: t, prefill: { value: d.value, date: dayOf(d.daysAgo) } });
    } else setOpen({ draft: d });
  };
  const tracker = open && typeof open === "object" && "tracker" in open ? open : null;
  const draft = open && typeof open === "object" && "draft" in open ? open.draft : null;
  const row = "flex w-full items-center gap-3 rounded-md px-2 py-2.5 text-left text-sm hover:bg-muted";

  return (
    <>
      <ResponsiveDialog open={open === "menu"} onOpenChange={(o) => !o && close()} title="Quick log">
        {!canWrite ? (
          <p className="pb-4 text-muted-foreground text-sm">You can view this workspace but not add to it.</p>
        ) : (
          <div className="grid gap-4 pb-4">
            {today && (
              <QuickLogInput
                ws={ws}
                personal={personal}
                today={today}
                trackers={trackers}
                trackersReady={trackersQ.isSuccess}
                onDraft={openDraft}
              />
            )}
            {personal && trackers.length > 0 && (
              <section aria-label="Trackers" className="grid">
                <h3 className="px-2 pb-1 text-muted-foreground text-xs">Trackers</h3>
                {trackers.map((t) => (
                  <button key={t.id} type="button" className={row} onClick={() => setOpen({ tracker: t })}>
                    <span className="flex" style={{ color: colorOf(t.color) }}>
                      <GawiIcon name="trackers" />
                    </span>
                    <span className="flex-1 font-medium">{t.name}</span>
                    <span className="text-muted-foreground text-xs">
                      {t.type === "yes_no"
                        ? t.today
                          ? "Done today"
                          : "Not yet"
                        : t.today !== null
                          ? fmt(t, t.today)
                          : ""}
                    </span>
                    <ChevronRight className="size-4 text-muted-foreground" />
                  </button>
                ))}
              </section>
            )}
            <section aria-label="More" className="grid">
              <h3 className="px-2 pb-1 text-muted-foreground text-xs">More</h3>
              {personal && (
                <button type="button" className={row} onClick={() => setOpen("food")}>
                  <GawiIcon name="food" className="text-food" />
                  <span className="flex-1 font-medium">Food</span>
                  <ChevronRight className="size-4 text-muted-foreground" />
                </button>
              )}
              <button type="button" className={row} onClick={() => setOpen("expense")}>
                <GawiIcon name="money" className="text-money" />
                <span className="flex-1 font-medium">Expense or income</span>
                <ChevronRight className="size-4 text-muted-foreground" />
              </button>
              <Link href="/tasks" className={row} onClick={close}>
                <GawiIcon name="tasks" className="text-task" />
                <span className="flex-1 font-medium">Task</span>
                <ChevronRight className="size-4 text-muted-foreground" />
              </Link>
              {personal && (
                <Link href="/diary" className={row} onClick={close}>
                  <GawiIcon name="diary" className="text-muted-foreground" />
                  <span className="flex-1 font-medium">Diary</span>
                  <ChevronRight className="size-4 text-muted-foreground" />
                </Link>
              )}
            </section>
            {personal && trackers.length === 0 && (
              <p className="px-2 text-muted-foreground text-sm">
                Add water, sleep or a habit in{" "}
                <Link className="underline underline-offset-4" href="/trackers" onClick={close}>
                  Trackers
                </Link>{" "}
                to log it here.
              </p>
            )}
          </div>
        )}
      </ResponsiveDialog>
      <LogDialog
        ws={ws}
        tracker={tracker?.tracker ?? null}
        last={tracker?.tracker.latest?.value ?? null}
        prefill={tracker?.prefill ?? null}
        showView
        open={!!tracker}
        onOpenChange={(o) => !o && close()}
      />
      {personal && today && (
        <AddFoodDialog ws={ws} date={today} meal={null} open={open === "food"} onOpenChange={(o) => !o && close()} />
      )}
      {personal && today && draft?.kind === "food" && (
        <AddFoodDialog
          ws={ws}
          date={dayOf(draft.daysAgo) ?? today}
          meal={draft.meal}
          initialQuery={draft.query}
          servings={draft.servings}
          open
          onOpenChange={(o) => !o && close()}
        />
      )}
      {draft?.kind === "money" && (
        <MoneyDraft ws={ws} shared={!personal} draft={draft} date={dayOf(draft.daysAgo)} onClose={close} />
      )}
      {/* Mounted only when chosen, so its accounts and categories aren't fetched on every page. */}
      {open === "expense" && <TxDialog ws={ws} shared={!personal} open onOpenChange={(o) => !o && close()} />}
    </>
  );
}

/** The transaction form filled in from a typed line. A peso amount never lands on a non-peso account. */
function MoneyDraft({
  ws,
  shared,
  draft,
  date,
  onClose,
}: {
  ws: string;
  shared: boolean;
  draft: Extract<Draft, { kind: "money" }>;
  date?: string;
  onClose: () => void;
}) {
  const accounts = useAccounts(ws).data ?? [];
  const acct = accounts.find((a) => a.id === draft.accountId);
  const hasCash = accounts.some((a) => a.kind === "cash" && !a.archived);
  const accountId =
    acct && !(draft.pesos && acct.currency !== "PHP") ? acct.id : draft.cash && !hasCash ? CASH : undefined;
  return (
    <TxDialog
      ws={ws}
      shared={shared}
      defaults={{
        type: draft.type,
        accountId,
        amount: draft.amount,
        payee: draft.payee,
        categoryId: draft.categoryId,
        date,
      }}
      showView
      open
      onOpenChange={(o) => !o && onClose()}
    />
  );
}
