"use client";
import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { StatusPanel } from "@/components/common/status-art";
import { useWorkspace } from "@/components/shell/workspace-context";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { addDaysLocal } from "@/lib/format";
import { useToday } from "@/lib/use-today";
import { cn } from "@/lib/utils";
import { type CompareData, useCompare } from "./api";
import { fmtChange, fmtMetric, type Kind, monthEnd, rangeText } from "./format";
import { VerdictChip } from "./parts";

type Preset = "year" | "month" | "30d" | "custom";
const RANGE = /^\d{4}-\d{2}-\d{2}\.\.\d{4}-\d{2}-\d{2}$/;

/** Same calendar day in another year/month, kept inside that month (Feb 29 → Feb 28). */
function sameDayIn(ym: string, day: string) {
  const end = monthEnd(ym);
  const d = `${ym}-${day}`;
  return d > end ? end : d;
}

/**
 * Presets compare like with like: period A stops at the point period B has reached today, so a year or month
 * that isn't over is never judged against a whole one.
 */
function presetRanges(p: Exclude<Preset, "custom">, today: string) {
  const y = Number(today.slice(0, 4));
  if (p === "year")
    return {
      a: `${y - 1}-01-01..${sameDayIn(`${y - 1}-${today.slice(5, 7)}`, today.slice(8))}`,
      b: `${y}-01-01..${today}`,
    };
  if (p === "month") {
    const ym = today.slice(0, 7);
    const [yy, mm] = ym.split("-").map(Number) as [number, number];
    const prev = mm === 1 ? `${yy - 1}-12` : `${yy}-${String(mm - 1).padStart(2, "0")}`;
    return { a: `${prev}-01..${sameDayIn(prev, today.slice(8))}`, b: `${ym}-01..${today}` };
  }
  const bFrom = addDaysLocal(today, -29);
  return { a: `${addDaysLocal(bFrom, -30)}..${addDaysLocal(bFrom, -1)}`, b: `${bFrom}..${today}` };
}

export function CompareView() {
  const today = useToday();
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const { workspace } = useWorkspace();
  const preset = (params.get("p") as Preset | null) ?? "year";
  const fallback = today && preset !== "custom" ? presetRanges(preset, today) : null;
  const a = RANGE.test(params.get("a") ?? "") ? params.get("a")! : (fallback?.a ?? "");
  const b = RANGE.test(params.get("b") ?? "") ? params.get("b")! : (fallback?.b ?? "");
  const q = useCompare(workspace?.id, a, b, !!a && !!b);
  const go = (p: Preset, ra?: string, rb?: string) => {
    const s = new URLSearchParams({ p });
    if (ra && rb) {
      s.set("a", ra);
      s.set("b", rb);
    }
    router.replace(`${path}?${s}`, { scroll: false });
  };

  return (
    <div className="mx-auto grid w-full max-w-5xl gap-5">
      <div className="grid gap-1">
        <Link
          href="/review"
          className="inline-flex w-fit items-center gap-1 text-muted-foreground text-sm hover:text-foreground"
        >
          <ChevronLeft className="size-4" /> Review
        </Link>
        <h1 className="font-semibold text-2xl tracking-tight">Compare periods</h1>
        <p className="text-muted-foreground text-sm">
          Two stretches of time side by side. Good or Worse is judged by your own goal for each one.
        </p>
      </div>
      <ToggleGroup
        type="single"
        size="sm"
        variant="outline"
        value={preset}
        onValueChange={(v) => v && go(v as Preset, ...(v === "custom" ? [a, b] : []))}
        aria-label="Comparison"
        className="flex-wrap justify-start"
      >
        <ToggleGroupItem value="year" className="px-3">
          This year vs last, to date
        </ToggleGroupItem>
        <ToggleGroupItem value="month" className="px-3">
          This month vs last, to date
        </ToggleGroupItem>
        <ToggleGroupItem value="30d" className="px-3">
          Last 30 days vs the 30 before
        </ToggleGroupItem>
        <ToggleGroupItem value="custom" className="px-3">
          Custom
        </ToggleGroupItem>
      </ToggleGroup>
      {preset === "custom" && <CustomRanges a={a} b={b} onApply={(ra, rb) => go("custom", ra, rb)} />}

      {!a || !b ? (
        <p className="text-muted-foreground text-sm">Pick dates for period A and period B, then press Compare.</p>
      ) : q.isError ? (
        <StatusPanel kind="error" title="Couldn't compare these periods">
          {q.error.message}
        </StatusPanel>
      ) : !q.data ? (
        <Skeleton className="h-72 w-full" />
      ) : (
        <div
          className={cn("grid gap-5 transition-opacity", q.isPlaceholderData && "opacity-50")}
          aria-busy={q.isPlaceholderData}
        >
          <Results d={q.data} />
        </div>
      )}
    </div>
  );
}

function CustomRanges({ a, b, onApply }: { a: string; b: string; onApply: (a: string, b: string) => void }) {
  const split = (r: string) => (r ? (r.split("..") as [string, string]) : ["", ""]);
  const [[af, at], setA] = useState(split(a));
  const [[bf, bt], setB] = useState(split(b));
  const valid = af && at && bf && bt && at >= af && bt >= bf;
  return (
    <Card className="flex flex-row flex-wrap items-end gap-4 p-4">
      <fieldset className="grid gap-1.5">
        <legend className="mb-1.5 font-medium text-sm">Period A</legend>
        <div className="flex items-center gap-2">
          <Label htmlFor="cmp-af" className="sr-only">
            Period A from
          </Label>
          <Input id="cmp-af" type="date" value={af} onChange={(e) => setA([e.target.value, at])} className="w-40" />
          <span className="text-muted-foreground text-sm">to</span>
          <Label htmlFor="cmp-at" className="sr-only">
            Period A to
          </Label>
          <Input id="cmp-at" type="date" value={at} onChange={(e) => setA([af, e.target.value])} className="w-40" />
        </div>
      </fieldset>
      <fieldset className="grid gap-1.5">
        <legend className="mb-1.5 font-medium text-sm">Period B</legend>
        <div className="flex items-center gap-2">
          <Label htmlFor="cmp-bf" className="sr-only">
            Period B from
          </Label>
          <Input id="cmp-bf" type="date" value={bf} onChange={(e) => setB([e.target.value, bt])} className="w-40" />
          <span className="text-muted-foreground text-sm">to</span>
          <Label htmlFor="cmp-bt" className="sr-only">
            Period B to
          </Label>
          <Input id="cmp-bt" type="date" value={bt} onChange={(e) => setB([bf, e.target.value])} className="w-40" />
        </div>
      </fieldset>
      <Button disabled={!valid} onClick={() => onApply(`${af}..${at}`, `${bf}..${bt}`)}>
        Compare
      </Button>
    </Card>
  );
}

function Results({ d }: { d: CompareData }) {
  const groups = [...new Set(d.rows.map((r) => r.group))];
  const A = rangeText(d.a.from, d.a.to);
  const B = rangeText(d.b.from, d.b.to);
  const better = (r: CompareData["rows"][number]) => (r.direction === "down" ? "Lower is better" : "Higher is better");
  return (
    <>
      <div className="grid gap-1 text-sm sm:grid-cols-2">
        <span>
          <span className="font-medium">A</span> <span className="text-muted-foreground">{A}</span>
        </span>
        <span>
          <span className="font-medium">B</span> <span className="text-muted-foreground">{B}</span>
        </span>
      </div>
      {/* Desktop: one table */}
      <Card className="hidden overflow-hidden p-0 sm:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Metric</TableHead>
              <TableHead className="text-right">A</TableHead>
              <TableHead className="text-right">B</TableHead>
              <TableHead className="text-right">Change</TableHead>
              <TableHead>Result</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {groups.flatMap((g) => [
              <TableRow key={`g-${g}`} className="bg-muted/40 hover:bg-muted/40">
                <TableCell colSpan={5} className="py-1.5 font-medium text-muted-foreground text-xs">
                  {g}
                </TableCell>
              </TableRow>,
              ...d.rows
                .filter((r) => r.group === g)
                .map((r) => (
                  <TableRow key={r.key}>
                    <TableCell>
                      <div className="font-medium">{r.label}</div>
                      <div className="text-muted-foreground text-xs">
                        {r.hint} · {better(r)}
                      </div>
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs tabular-nums">
                      {fmtMetric(r.kind as Kind, r.unit, r.a)}
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs tabular-nums">
                      {fmtMetric(r.kind as Kind, r.unit, r.b)}
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs tabular-nums">
                      {fmtChange(r.kind as Kind, r.unit, r.change)}
                      {r.pct !== null && r.kind !== "percent" && (
                        <span className="ml-1 text-muted-foreground">
                          ({r.pct > 0 ? "+" : ""}
                          {r.pct}%)
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      <VerdictChip v={r.verdict} change={r.change} />
                    </TableCell>
                  </TableRow>
                )),
            ])}
          </TableBody>
        </Table>
      </Card>
      {/* Phone: one card per metric */}
      <ul className="grid gap-2 sm:hidden">
        {d.rows.map((r) => (
          <li key={r.key}>
            <Card className="gap-2 p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate font-medium text-sm">{r.label}</div>
                  <div className="text-muted-foreground text-xs">
                    {r.group} · {r.hint}
                  </div>
                </div>
                <VerdictChip v={r.verdict} change={r.change} />
              </div>
              <div className="grid grid-cols-3 gap-2 text-xs">
                <span>
                  <span className="block text-muted-foreground">A</span>
                  <span className="font-mono tabular-nums">{fmtMetric(r.kind as Kind, r.unit, r.a)}</span>
                </span>
                <span>
                  <span className="block text-muted-foreground">B</span>
                  <span className="font-mono tabular-nums">{fmtMetric(r.kind as Kind, r.unit, r.b)}</span>
                </span>
                <span>
                  <span className="block text-muted-foreground">Change</span>
                  <span className="font-mono tabular-nums">{fmtChange(r.kind as Kind, r.unit, r.change) || "—"}</span>
                </span>
              </div>
              <div className="text-muted-foreground text-xs">{better(r)}</div>
            </Card>
          </li>
        ))}
      </ul>
      <p className="text-muted-foreground text-xs">
        Changes under 1% count as Same. Money is compared per month, so periods of different lengths compare fairly.
      </p>
    </>
  );
}
