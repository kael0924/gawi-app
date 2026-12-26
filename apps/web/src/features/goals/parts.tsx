import {
  formatPesos,
  GOAL_BONUS,
  GOAL_SIZE_LABEL,
  GOAL_STEP_XP,
  type GoalLinkType,
  type GoalSize,
  type GoalStepInput,
} from "@gawi/validation";
import { Link2 } from "lucide-react";
import Link from "next/link";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { num, shortDate } from "@/lib/format";
import { useShowXp } from "@/lib/preferences";
import { cn } from "@/lib/utils";
import type { Goal, GoalStep, LinkOptions } from "./api";

/* ---------- formatting ---------- */

export const valueText = (v: number, unit: string) =>
  unit === "PHP" ? formatPesos(v) : `${num(Math.round(v * 10) / 10)}${unit ? ` ${unit}` : ""}`;

type ResolvedLink = Extract<NonNullable<GoalStep["link"]>, { name: string }>;
export const resolved = (l: GoalStep["link"]): ResolvedLink | null => (l && "name" in l ? l : null);

/** "Ticks itself when Weight drops to 90 kg · Now 92 kg" */
export function linkSentence(step: GoalStep, startDate: string) {
  const l = resolved(step.link);
  if (!step.link) return null;
  if (!l) return "What it followed was removed. Tick it by hand.";
  if (l.mode === "payoff")
    return `Ticks itself when ${l.name} is paid off · ${l.current ? `${valueText(l.current, l.unit)} left` : "Paid off"}`;
  const target = valueText(step.link.target, l.unit);
  const now = l.current === null ? "Nothing logged yet" : `Now ${valueText(l.current, l.unit)}`;
  if (l.mode === "total") return `Ticks itself at ${target} logged since ${shortDate(startDate)} · ${now}`;
  if (l.mode === "saved") return `Ticks itself when ${l.name} reaches ${target} · ${now}`;
  return `Ticks itself when ${l.name} ${l.direction === "decrease" ? "drops to" : "reaches"} ${target} · ${now}`;
}

export function LinkChip({ step }: { step: GoalStep }) {
  if (!step.link) return null;
  const l = resolved(step.link);
  return (
    <span className="inline-flex min-w-0 items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 text-muted-foreground text-xs">
      <Link2 className="size-3 shrink-0" />
      <span className="truncate">{l ? `Linked to ${l.name}` : "Link removed"}</span>
    </span>
  );
}

export function SizeBadge({ goal, quiet }: { goal: Pick<Goal, "size" | "bonus" | "status">; quiet?: boolean }) {
  const active = goal.status === "active" && !quiet;
  const showXp = useShowXp();
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-xs tabular-nums",
        active ? "bg-[var(--warn-bg)] text-[var(--warn)]" : "border text-muted-foreground",
      )}
      title={
        goal.bonus.size !== goal.size
          ? `Chosen size ${GOAL_SIZE_LABEL[goal.size]}. With fewer steps the ${GOAL_SIZE_LABEL[goal.bonus.size]} bonus applies.`
          : undefined
      }
    >
      {GOAL_SIZE_LABEL[goal.size]}
      {showXp && ` · +${goal.bonus.amount} XP`}
    </span>
  );
}

export function XpPill({ earned }: { earned: number }) {
  const showXp = useShowXp();
  if (!showXp) return null;
  return earned > 0 ? (
    <span className="shrink-0 rounded-full bg-[var(--ok-bg)] px-2 py-0.5 text-[var(--ok)] text-xs tabular-nums">
      +{earned} XP
    </span>
  ) : (
    <span className="shrink-0 rounded-full border px-2 py-0.5 text-muted-foreground text-xs tabular-nums">
      {GOAL_STEP_XP} XP
    </span>
  );
}

export function Bar({ value, total }: { value: number; total: number }) {
  const pct = total ? Math.round((value / total) * 100) : 0;
  return (
    <div className="flex items-center gap-3">
      <div
        className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-valuenow={value}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-label={`${value} of ${total} steps`}
      >
        <div className="h-full rounded-full bg-[var(--ok)]" style={{ width: `${pct}%` }} />
      </div>
      <span className="shrink-0 text-muted-foreground text-xs tabular-nums">
        {value} of {total} steps
      </span>
    </div>
  );
}

export function GoalTabs({ active }: { active: "list" | "timeline" }) {
  const tab = (href: string, label: string, on: boolean) => (
    <Link
      href={href}
      aria-current={on ? "page" : undefined}
      className={cn(
        "rounded-md px-3 py-1.5 font-medium text-sm",
        on ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground",
      )}
    >
      {label}
    </Link>
  );
  return (
    <nav aria-label="Goal views" className="flex gap-1">
      {tab("/goals", "Goals", active === "list")}
      {tab("/goals/timeline", "Timeline", active === "timeline")}
    </nav>
  );
}

/* ---------- step editing (new goal and step dialog) ---------- */

export type StepDraft = { key: string; title: string; dueDate: string; linked: boolean; link: string; target: string };
export const newDraft = (title = ""): StepDraft => ({
  key: Math.random().toString(36).slice(2),
  title,
  dueDate: "",
  linked: false,
  link: "",
  target: "",
});

export function draftFromStep(s: GoalStep): StepDraft {
  const l = s.link;
  return {
    key: s.id,
    title: s.title,
    dueDate: s.dueDate ?? "",
    linked: !!l,
    link: l ? `${l.type}:${l.id}` : "",
    target: l ? String(l.type === "savings" ? l.target / 100 : l.target) : "",
  };
}

/** Returns the step input, or an error message for the first problem. */
export function draftToInput(d: StepDraft): GoalStepInput | string {
  if (!d.title.trim()) return "Name every step";
  if (!d.linked) return { title: d.title.trim(), dueDate: d.dueDate || null, link: null };
  const [type, id] = d.link.split(":") as [GoalLinkType, string];
  const target = Number(d.target.replace(/,/g, ""));
  if (!id) return `Pick what “${d.title.trim()}” follows`;
  // A loan or debt step ticks when nothing is left: there's no number to set.
  if (type === "loan" || type === "debt")
    return { title: d.title.trim(), dueDate: d.dueDate || null, link: { type, id, target: 0 } };
  if (!d.target.trim() || !Number.isFinite(target)) return `Set the number “${d.title.trim()}” ticks at`;
  return { title: d.title.trim(), dueDate: d.dueDate || null, link: { type, id, target } };
}

export function unitFor(link: string, opts: LinkOptions | undefined) {
  const [type, id] = link.split(":");
  if (type === "savings") return "₱";
  return opts?.trackers.find((t) => t.id === id)?.unit ?? "";
}

export function LinkFields({
  draft,
  onChange,
  opts,
  idPrefix,
}: {
  draft: StepDraft;
  onChange: (d: StepDraft) => void;
  opts: LinkOptions | undefined;
  idPrefix: string;
}) {
  const t = opts?.trackers.find((x) => `tracker:${x.id}` === draft.link);
  const payoff = draft.link.startsWith("loan:") || draft.link.startsWith("debt:");
  const none = opts && !opts.trackers.length && !opts.savings.length && !opts.loans.length && !opts.debts.length;
  if (none)
    return (
      <p className="text-muted-foreground text-sm">
        Nothing to link yet. Add a tracker, savings goal, loan or debt first, or keep this step manual.
      </p>
    );
  return (
    <div className={cn("grid gap-2", !payoff && "sm:grid-cols-[minmax(0,1fr)_10rem]")}>
      <div className="grid gap-1">
        <Label htmlFor={`${idPrefix}-src`} className="text-muted-foreground text-xs">
          Follows
        </Label>
        <Select value={draft.link} onValueChange={(v) => onChange({ ...draft, link: v })}>
          <SelectTrigger id={`${idPrefix}-src`} className="w-full">
            <SelectValue placeholder="Pick what this step follows" />
          </SelectTrigger>
          <SelectContent>
            {!!opts?.trackers.length && (
              <SelectGroup>
                <SelectLabel>Trackers and skills</SelectLabel>
                {opts.trackers.map((x) => (
                  <SelectItem key={x.id} value={`tracker:${x.id}`}>
                    {x.name}
                  </SelectItem>
                ))}
              </SelectGroup>
            )}
            {!!opts?.savings.length && (
              <SelectGroup>
                <SelectLabel>Savings goals</SelectLabel>
                {opts.savings.map((x) => (
                  <SelectItem key={x.id} value={`savings:${x.id}`}>
                    {x.name}
                  </SelectItem>
                ))}
              </SelectGroup>
            )}
            {!!opts?.loans.length && (
              <SelectGroup>
                <SelectLabel>Loans</SelectLabel>
                {opts.loans.map((x) => (
                  <SelectItem key={x.id} value={`loan:${x.id}`}>
                    {x.name}
                  </SelectItem>
                ))}
              </SelectGroup>
            )}
            {!!opts?.debts.length && (
              <SelectGroup>
                <SelectLabel>Debts</SelectLabel>
                {opts.debts.map((x) => (
                  <SelectItem key={x.id} value={`debt:${x.id}`}>
                    {x.name}
                  </SelectItem>
                ))}
              </SelectGroup>
            )}
          </SelectContent>
        </Select>
      </div>
      {payoff ? (
        <p className="text-muted-foreground text-xs">Ticks itself when it's paid off.</p>
      ) : (
        <div className="grid gap-1">
          <Label htmlFor={`${idPrefix}-target`} className="text-muted-foreground text-xs">
            {t?.mode === "total" ? "Total to reach" : t?.direction === "decrease" ? "Ticks at or under" : "Ticks at"}
          </Label>
          <div className="relative">
            <Input
              id={`${idPrefix}-target`}
              inputMode="decimal"
              autoComplete="off"
              placeholder="0"
              value={draft.target}
              onChange={(e) => onChange({ ...draft, target: e.target.value })}
              className={unitFor(draft.link, opts) ? "pr-12" : undefined}
            />
            <span className="-translate-y-1/2 pointer-events-none absolute top-1/2 right-3 text-muted-foreground text-xs">
              {unitFor(draft.link, opts)}
            </span>
          </div>
        </div>
      )}
      {t?.mode === "total" && (
        <p className="text-muted-foreground text-xs sm:col-span-2">
          {t.name} adds up each day, so this counts everything logged from the goal's start.
        </p>
      )}
    </div>
  );
}

export function KindToggle({
  draft,
  onChange,
  label,
}: {
  draft: StepDraft;
  onChange: (d: StepDraft) => void;
  label: string;
}) {
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      size="sm"
      value={draft.linked ? "linked" : "manual"}
      onValueChange={(v) => v && onChange({ ...draft, linked: v === "linked" })}
      aria-label={label}
    >
      <ToggleGroupItem value="manual">Manual</ToggleGroupItem>
      <ToggleGroupItem value="linked">Linked</ToggleGroupItem>
    </ToggleGroup>
  );
}

export const SIZES: { size: GoalSize; label: string; xp: number }[] = (["small", "medium", "big"] as const).map(
  (s) => ({
    size: s,
    label: GOAL_SIZE_LABEL[s],
    xp: GOAL_BONUS[s],
  }),
);
