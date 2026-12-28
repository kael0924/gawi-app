// Loading placeholders shaped like the real screens, so nothing jumps when data lands. Pure markup (no hooks), so
// server pages can use them as Suspense fallbacks too. The pulse lives in <Skeleton> and stops for reduced motion.
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

const range = (n: number) => Array.from({ length: n }, (_, i) => i);
// Varied widths read as text; identical bars read as a loading bar.
const WIDTHS = ["w-11/12", "w-3/4", "w-5/6", "w-2/3", "w-4/5", "w-1/2"];

/* ------------------------------------------------------------------ building blocks */

/** A card outline with the same border and radius as <Card>. */
export function Panel({ className, children }: { className?: string; children?: React.ReactNode }) {
  return <div className={cn("rounded-xl border bg-card p-5", className)}>{children}</div>;
}

export function Lines({ n = 3, className }: { n?: number; className?: string }) {
  return (
    <div className={cn("grid gap-2.5", className)}>
      {range(n).map((i) => (
        <Skeleton key={i} className={cn("h-3.5", WIDTHS[i % WIDTHS.length])} />
      ))}
    </div>
  );
}

/** Title, one line under it, and the buttons on the right: the head of nearly every screen. */
export function HeaderSkeleton({ actions = 1, sub = true }: { actions?: number; sub?: boolean }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="grid gap-2">
        <Skeleton className="h-7 w-44" />
        {sub && <Skeleton className="h-4 w-60 max-w-[70vw]" />}
      </div>
      {actions > 0 && (
        <div className="flex gap-2">
          {range(actions).map((i) => (
            <Skeleton key={i} className={cn("h-9 rounded-md", i === actions - 1 ? "w-28" : "w-20")} />
          ))}
        </div>
      )}
    </div>
  );
}

/** List rows: a mark on the left, two lines, something small on the right. */
export function Rows({ n = 4, mark = "square" }: { n?: number; mark?: "square" | "circle" | "none" }) {
  return (
    <div className="grid divide-y">
      {range(n).map((i) => (
        <div key={i} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
          {mark !== "none" && (
            <Skeleton className={cn("size-8 shrink-0", mark === "circle" ? "rounded-full" : "rounded-lg")} />
          )}
          <div className="grid flex-1 gap-1.5">
            <Skeleton className={cn("h-3.5", WIDTHS[i % WIDTHS.length], "max-w-72")} />
            <Skeleton className="h-3 w-24" />
          </div>
          <Skeleton className="h-4 w-14" />
        </div>
      ))}
    </div>
  );
}

/** The habit grid: little squares, as on Progress and the tracker cards. */
export function SquareGrid({
  cols,
  rows,
  size = "size-3",
  className,
}: {
  cols: number;
  rows: number;
  size?: string;
  className?: string;
}) {
  return (
    <div className={cn("grid w-max gap-1", className)} style={{ gridTemplateColumns: `repeat(${cols}, auto)` }}>
      {range(cols * rows).map((i) => (
        <Skeleton key={i} className={cn(size, "rounded-[3px]")} />
      ))}
    </div>
  );
}

function Tiles({ n, className }: { n: number; className?: string }) {
  return (
    <div className={cn("grid grid-cols-2 gap-3", n === 4 && "lg:grid-cols-4", n === 3 && "sm:grid-cols-3", className)}>
      {range(n).map((i) => (
        <Panel key={i} className="grid gap-3 p-4">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-7 w-24" />
        </Panel>
      ))}
    </div>
  );
}

/** Wraps a body in the standard page column with a header on top. */
export function PageSkeleton({
  actions = 1,
  sub = true,
  className,
  children,
}: {
  actions?: number;
  sub?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("mx-auto grid w-full max-w-5xl grid-cols-[minmax(0,1fr)] gap-6", className)} aria-busy="true">
      <span className="sr-only">Loading</span>
      <HeaderSkeleton actions={actions} sub={sub} />
      {children}
    </div>
  );
}

/* ------------------------------------------------------------------ screens */

export function CalendarBody() {
  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      <div className="grid grid-cols-7 border-b">
        {range(7).map((i) => (
          <div key={i} className="grid place-items-center py-2.5">
            <Skeleton className="h-3 w-7" />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {range(35).map((i) => (
          <div key={i} className={cn("h-16 border-b p-2 sm:h-24", i % 7 !== 6 && "border-r")}>
            <Skeleton className="size-4 rounded" />
            {(i * 7) % 5 === 0 && <Skeleton className="mt-2 hidden h-3 w-4/5 sm:block" />}
          </div>
        ))}
      </div>
    </div>
  );
}

export function CalendarSkeleton() {
  return (
    <PageSkeleton actions={3}>
      <div className="flex items-center gap-2">
        <Skeleton className="size-8 rounded-md" />
        <Skeleton className="size-8 rounded-md" />
        <Skeleton className="h-8 w-16 rounded-md" />
      </div>
      <CalendarBody />
    </PageSkeleton>
  );
}

/** The diary's own layout (data-bleed, like DiaryView): the day on the left, the month and search on the right. */
export function DiaryBody() {
  return (
    <div
      data-bleed
      className="grid w-full grid-cols-[minmax(0,1fr)] lg:h-[calc(100svh-3.5rem)] lg:grid-cols-[minmax(0,1fr)_300px]"
    >
      <div className="grid min-w-0 content-start">
        <div className="flex items-center gap-2 border-b px-3 py-2 md:px-5">
          <Skeleton className="size-9 rounded-md" />
          <div className="grid flex-1 justify-items-center gap-1.5">
            <Skeleton className="h-4 w-16" />
            <Skeleton className="h-3 w-40" />
          </div>
          <Skeleton className="size-9 rounded-md" />
        </div>
        <div className="mx-auto grid w-full max-w-[70ch] gap-5 px-4 pt-5 md:px-8 md:pt-8">
          <div className="grid grid-cols-5 gap-2">
            {range(5).map((i) => (
              <Skeleton key={i} className="h-9 rounded-md" />
            ))}
          </div>
          <Skeleton className="h-14 rounded-lg" />
          <Lines n={4} className="min-h-40" />
        </div>
      </div>
      <div className="grid content-start gap-4 border-t bg-sidebar p-4 lg:border-t-0 lg:border-l">
        <Skeleton className="mx-auto h-4 w-28" />
        <div className="grid grid-cols-7 gap-1.5">
          {range(35).map((i) => (
            <Skeleton key={i} className="aspect-square rounded-md" />
          ))}
        </div>
        <Skeleton className="h-9 rounded-md" />
      </div>
    </div>
  );
}

export function DiarySkeleton() {
  return (
    <div className="contents" aria-busy="true">
      <span className="sr-only">Loading</span>
      <DiaryBody />
    </div>
  );
}

export function FoodDayBody() {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
      <Panel className="grid gap-4">
        <div className="grid gap-1.5">
          <Skeleton className="h-4 w-20" />
          <Skeleton className="h-3 w-28" />
        </div>
        <Skeleton className="h-9 w-24" />
        <div className="grid gap-2.5">
          {range(3).map((i) => (
            <div key={i} className="flex justify-between">
              <Skeleton className="h-3 w-14" />
              <Skeleton className="h-3 w-8" />
            </div>
          ))}
        </div>
      </Panel>
      <Panel>
        <Rows n={4} mark="none" />
      </Panel>
    </div>
  );
}

export function FoodWeekBody() {
  const heights = ["h-16", "h-28", "h-20", "h-32", "h-12", "h-24", "h-20"];
  return (
    <Panel className="grid gap-4">
      <div className="grid h-40 grid-cols-7 items-end gap-3">
        {heights.map((h, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: fixed placeholder list
          <Skeleton key={i} className={cn("rounded-md", h)} />
        ))}
      </div>
      <div className="grid grid-cols-7 gap-3">
        {range(7).map((i) => (
          <Skeleton key={i} className="mx-auto h-3 w-6" />
        ))}
      </div>
    </Panel>
  );
}

function FoodHead() {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Skeleton className="h-8 w-28 rounded-md" />
      <span className="flex-1" />
      <Skeleton className="h-8 w-36 rounded-md" />
    </div>
  );
}

export function FoodSkeleton({ week }: { week?: boolean }) {
  return (
    <PageSkeleton actions={1}>
      <FoodHead />
      {week ? <FoodWeekBody /> : <FoodDayBody />}
    </PageSkeleton>
  );
}

function GoalCard() {
  return (
    <Panel className="grid gap-4">
      <div className="flex items-start justify-between gap-3">
        <div className="grid flex-1 gap-1.5">
          <Skeleton className="h-4 w-3/5" />
          <Skeleton className="h-3 w-24" />
        </div>
        <Skeleton className="h-6 w-12 rounded-full" />
      </div>
      <Skeleton className="h-2 rounded-full" />
      <div className="grid gap-2">
        {range(3).map((i) => (
          <div key={i} className="flex items-center gap-2">
            <Skeleton className="size-4 rounded-full" />
            <Skeleton className={cn("h-3", WIDTHS[i])} />
          </div>
        ))}
      </div>
    </Panel>
  );
}

export function GoalsBody() {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {range(4).map((i) => (
        <GoalCard key={i} />
      ))}
    </div>
  );
}

export function GoalsSkeleton() {
  return (
    <PageSkeleton actions={2}>
      <GoalsBody />
    </PageSkeleton>
  );
}

export function TimelineBody() {
  const bars = ["col-span-4 col-start-1", "col-span-6 col-start-3", "col-span-3 col-start-7", "col-span-5 col-start-8"];
  return (
    <Panel className="grid gap-4">
      <div className="grid grid-cols-12 gap-2">
        {range(12).map((i) => (
          <Skeleton key={i} className="h-3" />
        ))}
      </div>
      {bars.map((b, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: fixed placeholder list
        <div key={i} className="grid gap-1.5">
          <Skeleton className="h-3 w-32" />
          <div className="grid grid-cols-12 gap-2">
            <Skeleton className={cn("h-5 rounded-md", b)} />
          </div>
        </div>
      ))}
    </Panel>
  );
}

export function TimelineSkeleton() {
  return (
    <PageSkeleton actions={1}>
      <TimelineBody />
    </PageSkeleton>
  );
}

/** Goal, loan and tracker pages: a back link, a summary and a list. */
export function DetailSkeleton({ tiles = 3, grid }: { tiles?: number; grid?: boolean }) {
  return (
    <div className="mx-auto grid w-full max-w-5xl grid-cols-[minmax(0,1fr)] gap-5" aria-busy="true">
      <span className="sr-only">Loading</span>
      <Skeleton className="h-4 w-20" />
      <HeaderSkeleton actions={2} />
      {tiles > 0 && <Tiles n={tiles} />}
      {grid && (
        <Panel className="overflow-hidden">
          <SquareGrid cols={26} rows={7} />
        </Panel>
      )}
      <Panel>
        <Rows n={5} mark="circle" />
      </Panel>
    </div>
  );
}

export function MoneyOverviewBody() {
  return (
    <div className="grid gap-4">
      <Tiles n={2} className="sm:grid-cols-2" />
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel className="grid gap-4">
          <Skeleton className="h-4 w-24" />
          <Rows n={3} />
        </Panel>
        <Panel className="grid gap-4">
          <Skeleton className="h-4 w-32" />
          <Rows n={4} mark="circle" />
        </Panel>
      </div>
    </div>
  );
}

/** Budgets and savings goals: rows with a progress bar under each. */
export function ProgressRows({ n = 3 }: { n?: number }) {
  return (
    <div className="grid gap-3">
      {range(n).map((i) => (
        <Panel key={i} className="grid gap-3 p-4">
          <div className="flex items-center justify-between gap-3">
            <Skeleton className={cn("h-4", WIDTHS[i], "max-w-48")} />
            <Skeleton className="h-4 w-20" />
          </div>
          <Skeleton className="h-2 rounded-full" />
        </Panel>
      ))}
    </div>
  );
}

export function ProgressSkeleton() {
  return (
    <div className="mx-auto grid w-full max-w-5xl gap-5" aria-busy="true">
      <span className="sr-only">Loading</span>
      <HeaderSkeleton actions={1} />
      <Skeleton className="h-12 rounded-xl" />
      <div className="grid gap-4 md:grid-cols-2">
        <Panel className="grid gap-5">
          <div className="flex items-center gap-4">
            <Skeleton className="size-16 rounded-full" />
            <div className="grid gap-2">
              <Skeleton className="h-5 w-28" />
              <Skeleton className="h-3 w-24" />
            </div>
          </div>
          <div className="grid grid-cols-4 gap-3">
            {range(4).map((i) => (
              <div key={i} className="grid gap-1.5">
                <Skeleton className="h-3 w-12" />
                <Skeleton className="h-4 w-10" />
              </div>
            ))}
          </div>
        </Panel>
        <Panel className="grid gap-3">
          <Skeleton className="h-4 w-24" />
          <div className="flex h-24 items-end gap-1.5">
            {range(14).map((i) => (
              <Skeleton key={i} className="flex-1 rounded-[3px]" style={{ height: `${20 + ((i * 37) % 70)}%` }} />
            ))}
          </div>
        </Panel>
      </div>
      <Panel className="grid gap-4 overflow-hidden">
        <Skeleton className="h-4 w-36" />
        <SquareGrid cols={53} rows={7} size="size-2.5" />
      </Panel>
    </div>
  );
}

export function ReviewBody() {
  return (
    <div className="grid gap-5">
      <Tiles n={4} />
      <div className="grid gap-4 md:grid-cols-2">
        {range(4).map((i) => (
          <Panel key={i} className="grid gap-4">
            <Skeleton className="h-4 w-32" />
            <Lines n={3} />
            <Skeleton className="h-16 rounded-lg" />
          </Panel>
        ))}
      </div>
    </div>
  );
}

export function ReviewSkeleton() {
  return (
    <PageSkeleton actions={3} className="gap-5">
      <ReviewBody />
    </PageSkeleton>
  );
}

export function CompareBody() {
  return (
    <Panel className="grid gap-0 p-0">
      {range(8).map((i) => (
        <div
          key={i}
          className="grid grid-cols-[minmax(0,1fr)_64px_64px_80px] items-center gap-3 border-b px-4 py-3 last:border-0"
        >
          <div className="grid gap-1.5">
            <Skeleton className={cn("h-3.5", WIDTHS[i % WIDTHS.length], "max-w-40")} />
            <Skeleton className="h-3 w-24" />
          </div>
          <Skeleton className="h-3.5 w-10" />
          <Skeleton className="h-3.5 w-10" />
          <Skeleton className="h-6 w-16 rounded-full" />
        </div>
      ))}
    </Panel>
  );
}

export function CompareSkeleton() {
  return (
    <PageSkeleton actions={0} className="gap-5">
      <div className="flex flex-wrap gap-2">
        {range(4).map((i) => (
          <Skeleton key={i} className="h-8 w-36 rounded-md" />
        ))}
      </div>
      <CompareBody />
    </PageSkeleton>
  );
}

export function TrackerCards({ n = 6 }: { n?: number }) {
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-3">
      {range(n).map((i) => (
        <Panel key={i} className="grid h-[178px] content-between gap-3">
          <div className="flex items-center gap-2">
            <Skeleton className="size-7 rounded-md" />
            <Skeleton className={cn("h-4", WIDTHS[i % WIDTHS.length], "max-w-32")} />
          </div>
          <Skeleton className="h-7 w-20" />
          <SquareGrid cols={14} rows={2} size="size-3" />
        </Panel>
      ))}
    </div>
  );
}

export function TodaySkeleton() {
  return (
    <div className="mx-auto grid w-full max-w-5xl gap-5" aria-busy="true">
      <span className="sr-only">Loading</span>
      <div className="grid gap-2">
        <Skeleton className="h-7 w-64" />
        <Skeleton className="h-4 w-40" />
      </div>
      <Tiles n={4} />
      <Panel className="grid gap-4">
        <Skeleton className="h-4 w-28" />
        <Rows n={4} mark="circle" />
      </Panel>
    </div>
  );
}

/** A settings card: heading, then label/control rows. */
export function SettingsCard({ rows = 3, avatar }: { rows?: number; avatar?: boolean }) {
  return (
    <Panel className="grid gap-5">
      <Skeleton className="h-4 w-28" />
      {avatar && (
        <div className="flex items-center gap-4">
          <Skeleton className="size-14 rounded-full" />
          <div className="grid flex-1 gap-2">
            <Skeleton className="h-3 w-3/4 max-w-80" />
            <Skeleton className="h-8 w-32 rounded-md" />
          </div>
        </div>
      )}
      {range(rows).map((i) => (
        <div key={i} className="flex items-center justify-between gap-4">
          <div className="grid flex-1 gap-1.5">
            <Skeleton className="h-3.5 w-32" />
            <Skeleton className={cn("h-3", WIDTHS[i % WIDTHS.length], "max-w-72")} />
          </div>
          <Skeleton className="h-5 w-9 rounded-full" />
        </div>
      ))}
    </Panel>
  );
}

export function NoteSkeleton() {
  return (
    // Same frame as NotesView (data-bleed fills the page), so nothing jumps when the note arrives.
    <div
      data-bleed
      className="grid w-full grid-cols-[minmax(0,1fr)] overflow-hidden md:h-[calc(100svh-3.5rem)] md:grid-cols-[minmax(260px,300px)_minmax(0,1fr)]"
      aria-busy="true"
    >
      <span className="sr-only">Loading</span>
      <div className="hidden gap-3 border-r p-4 md:grid md:content-start">
        <Skeleton className="h-9 rounded-md" />
        {range(5).map((i) => (
          <div key={i} className="grid gap-1.5 rounded-md p-2">
            <Skeleton className={cn("h-3.5", WIDTHS[i % WIDTHS.length])} />
            <Skeleton className="h-3 w-20" />
          </div>
        ))}
      </div>
      <div className="grid content-start gap-5 p-6">
        <Skeleton className="h-8 w-2/3" />
        <Skeleton className="h-4 w-1/3" />
        <Lines n={6} />
      </div>
    </div>
  );
}

export function InviteSkeleton() {
  return (
    <div className="mx-auto grid w-full max-w-md gap-4 pt-6" aria-busy="true">
      <span className="sr-only">Loading</span>
      <Panel className="grid justify-items-center gap-4 py-8">
        <Skeleton className="size-14 rounded-xl" />
        <Skeleton className="h-5 w-48" />
        <Lines n={2} className="w-64 justify-items-center" />
        <div className="flex gap-2">
          <Skeleton className="h-9 w-24 rounded-md" />
          <Skeleton className="h-9 w-24 rounded-md" />
        </div>
      </Panel>
    </div>
  );
}

export function WorkspaceManageSkeleton() {
  return (
    <div className="grid gap-5" aria-busy="true">
      <span className="sr-only">Loading</span>
      <Skeleton className="h-4 w-24" />
      <HeaderSkeleton actions={0} />
      <SettingsCard rows={1} avatar />
      <Panel>
        <Rows n={3} mark="circle" />
      </Panel>
    </div>
  );
}

export function TransactionsSkeleton() {
  return (
    <PageSkeleton actions={1} sub={false}>
      <div className="flex gap-4 border-b pb-2">
        {range(5).map((i) => (
          <Skeleton key={i} className="h-4 w-20" />
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <Skeleton className="h-9 w-48 rounded-md" />
        {range(3).map((i) => (
          <Skeleton key={i} className="h-9 w-32 rounded-md" />
        ))}
      </div>
      <Panel>
        <Rows n={6} mark="circle" />
      </Panel>
    </PageSkeleton>
  );
}
