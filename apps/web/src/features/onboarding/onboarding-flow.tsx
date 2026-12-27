"use client";
import type { HideableModule } from "@gawi/validation";
import { useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, LayoutGroup, motion } from "motion/react";
import { useTheme } from "next-themes";
import { type ReactNode, useEffect, useState } from "react";
import { toast } from "sonner";
import { GawiIcon, type GawiIconName } from "@/components/brand/gawi-icon";
import { GawiLockup } from "@/components/brand/gawi-mark";
// Onboarding after the first sign-in, one question at a time (design canvas "Onboarding", approved 2026-12-26).
// The right half is a small copy of the person's own Gawi that assembles as they answer: their name on the
// workspace, sidebar items sliding in, the lock turning on, the XP chip, their first habit with its first square.
// Picking a look applies it to the whole screen right away. Everything is saved at the end in one go; "Skip for
// now" saves nothing but marks onboarding done.
import { queueSplash } from "@/components/brand/splash";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useMe } from "@/lib/api";
import { call, client } from "@/lib/client";
import { enablePush, inDesktopApp } from "@/lib/push";
import { cn } from "@/lib/utils";

const GREENS = ["#26a641", "#39d353", "#0e4429", "#4ae168"];

const MODULES: { id: HideableModule; label: string; icon: GawiIconName }[] = [
  { id: "trackers", label: "Habits", icon: "trackers" },
  { id: "tasks", label: "Tasks", icon: "tasks" },
  { id: "money", label: "Money", icon: "money" },
  { id: "calendar", label: "Calendar", icon: "calendar" },
  { id: "goals", label: "Goals", icon: "goals" },
  { id: "food", label: "Food", icon: "food" },
  { id: "notes", label: "Notes", icon: "notes" },
  { id: "diary", label: "Diary", icon: "diary" },
];
const HABITS = ["Walk 20 minutes", "Drink 8 glasses of water", "Read 10 pages", "Sleep by 11 PM"];
type Theme = "light" | "dark" | "system";

type Answers = {
  name: string;
  twoFa: "now" | "later";
  modules: HideableModule[];
  habit: string;
  theme: Theme;
  xp: boolean;
  push: boolean;
  events: boolean;
  digest: boolean;
};

/** Steps in order; the habit question only shows when Habits are on. */
const STEP_IDS = ["name", "lock", "modules", "habit", "look", "remind", "calendar", "done"] as const;
type StepId = (typeof STEP_IDS)[number];

function Choice({
  on,
  onClick,
  title,
  hint,
  disabled,
  badge,
}: {
  on: boolean;
  onClick: () => void;
  title: string;
  hint: string;
  disabled?: boolean;
  badge?: string;
}) {
  return (
    <motion.button
      type="button"
      whileTap={disabled ? undefined : { scale: 0.98 }}
      onClick={onClick}
      disabled={disabled}
      aria-pressed={on}
      className={cn(
        "grid gap-1 rounded-xl border bg-card px-5 py-4 text-left transition-colors duration-200",
        "hover:border-foreground/30 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:border-border",
        on && "border-habit bg-habit/10 hover:border-habit",
      )}
    >
      <span className="flex items-center gap-2 font-medium">
        {title}
        {badge && (
          <span className="rounded-full bg-muted px-2 py-0.5 font-normal text-muted-foreground text-xs">{badge}</span>
        )}
      </span>
      <span className="text-muted-foreground text-sm">{hint}</span>
    </motion.button>
  );
}

function Chip({
  on,
  onClick,
  children,
  icon,
}: {
  on: boolean;
  onClick: () => void;
  children: ReactNode;
  icon?: GawiIconName;
}) {
  return (
    <motion.button
      type="button"
      layout
      whileTap={{ scale: 0.95 }}
      onClick={onClick}
      aria-pressed={on}
      className={cn(
        "gi-host flex h-12 items-center gap-2 rounded-full border bg-card px-4 font-medium transition-colors duration-200 hover:border-foreground/30",
        on && "border-habit bg-habit/10 hover:border-habit",
      )}
    >
      {icon && <GawiIcon name={icon} active={on} className="size-[18px]" />}
      {children}
    </motion.button>
  );
}

function Toggle({ on, onClick, title, hint }: { on: boolean; onClick: () => void; title: string; hint: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={onClick}
      className="flex items-center justify-between gap-5 rounded-xl border bg-card px-5 py-4 text-left transition-colors hover:border-foreground/30"
    >
      <span className="grid gap-1">
        <span className="font-medium">{title}</span>
        <span className="text-muted-foreground text-sm">{hint}</span>
      </span>
      <span
        className={cn(
          "relative h-[26px] w-11 shrink-0 rounded-full transition-colors duration-200",
          on ? "bg-habit" : "bg-muted",
        )}
      >
        <motion.span
          layout
          transition={{ type: "spring", stiffness: 700, damping: 35 }}
          className={cn("absolute top-[3px] size-5 rounded-full bg-white shadow-sm", on ? "right-[3px]" : "left-[3px]")}
        />
      </span>
    </button>
  );
}

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

/** The little Gawi on the right that builds itself from the answers. */
function Preview({ a, step }: { a: Answers; step: StepId }) {
  const first = a.name.trim().split(/\s+/)[0] ?? "";
  const done = step === "done";
  const at = STEP_IDS.indexOf(step);
  const visible = MODULES.filter((m) => a.modules.includes(m.id));
  const initials = (a.name.trim() || "G")
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  return (
    <div className="flex h-[560px] w-full max-w-[500px] overflow-hidden rounded-2xl border bg-background shadow-[0_28px_60px_-30px_rgba(0,0,0,.35)]">
      <div className="flex w-[168px] shrink-0 flex-col gap-0.5 border-r bg-sidebar p-3">
        <div className="mb-3 flex items-center gap-2 px-1">
          <span className="grid size-7 shrink-0 place-items-center rounded-md bg-[#18181b] font-semibold text-[#4ae168] text-[11px]">
            {initials}
          </span>
          <span className="grid min-w-0">
            <span className="truncate font-semibold text-xs">{first ? `${first}'s space` : "Personal"}</span>
            <span className="text-[11px] text-muted-foreground">Private</span>
          </span>
        </div>
        <span className="flex items-center gap-2 rounded-md bg-sidebar-accent px-2 py-1.5 font-medium text-[13px]">
          <GawiIcon name="today" active className="size-3.5" /> Today
        </span>
        <LayoutGroup>
          <AnimatePresence initial={false}>
            {visible.map((m) => (
              <motion.span
                key={m.id}
                layout
                initial={{ opacity: 0, x: -14 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -14 }}
                transition={{ type: "spring", stiffness: 500, damping: 34 }}
                className="flex items-center gap-2 px-2 py-1.5 text-[13px] text-muted-foreground"
              >
                <GawiIcon name={m.icon} className="size-3.5" /> {m.label}
              </motion.span>
            ))}
          </AnimatePresence>
        </LayoutGroup>
        <span
          className={cn(
            "mt-auto flex items-center gap-1.5 px-2 py-1.5 text-xs transition-colors",
            a.twoFa === "now" ? "text-habit" : "text-muted-foreground",
          )}
        >
          <GawiIcon name="lock" active={a.twoFa === "now"} className="size-3" />
          {a.twoFa === "now" ? "Two locks on" : "Password only"}
        </span>
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-3 p-5">
        <div className="flex items-center justify-between gap-2">
          <AnimatePresence mode="wait">
            <motion.span
              key={done ? "hi" : "today"}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              className="truncate font-semibold text-lg tracking-tight"
            >
              {done ? (first ? `${greeting()}, ${first}` : greeting()) : "Today"}
            </motion.span>
          </AnimatePresence>
          <AnimatePresence>
            {a.xp && at >= STEP_IDS.indexOf("look") && (
              <motion.span
                initial={{ scale: 0.3, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.3, opacity: 0 }}
                transition={{ type: "spring", stiffness: 600, damping: 20 }}
                className="rounded-full bg-habit/15 px-2 py-0.5 font-medium text-[11px] text-habit"
              >
                Level 1
              </motion.span>
            )}
          </AnimatePresence>
        </div>
        <AnimatePresence>
          {a.modules.includes("trackers") && at >= STEP_IDS.indexOf("habit") && (
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 12 }}
              className="grid gap-2.5 rounded-xl border p-3"
            >
              <span className="truncate font-medium text-[13px]">{a.habit.trim() || "Your first habit"}</span>
              <div className="flex gap-1.5">
                {Array.from({ length: 7 }, (_, i) => (
                  <motion.span
                    // biome-ignore lint/suspicious/noArrayIndexKey: seven fixed days
                    key={i}
                    animate={
                      i === 0 && done
                        ? { scale: [0.3, 1.25, 1], backgroundColor: "#39d353" }
                        : i === 0
                          ? {
                              boxShadow: [
                                "0 0 0 0 rgba(57,211,83,0)",
                                "0 0 0 5px rgba(57,211,83,.25)",
                                "0 0 0 0 rgba(57,211,83,0)",
                              ],
                            }
                          : {}
                    }
                    transition={
                      i === 0 && !done ? { duration: 1.8, repeat: Number.POSITIVE_INFINITY } : { duration: 0.6 }
                    }
                    className={cn(
                      "size-6 rounded-[5px] bg-muted",
                      i === 0 && !done && "border-[1.5px] border-[#39d353]",
                    )}
                  />
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
        <AnimatePresence>
          {a.modules.includes("tasks") && at >= STEP_IDS.indexOf("modules") && (
            <motion.div
              key="t"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 12 }}
              className="grid gap-1 rounded-xl border p-3"
            >
              <span className="text-muted-foreground text-xs">Tasks</span>
              <span className="text-[13px]">Nothing due today. Add one with N.</span>
            </motion.div>
          )}
          {a.modules.includes("money") && at >= STEP_IDS.indexOf("modules") && (
            <motion.div
              key="m"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 12 }}
              className="grid gap-1 rounded-xl border p-3"
            >
              <span className="text-muted-foreground text-xs">Money</span>
              <span className="text-[13px]">Your bills and budget show up here.</span>
            </motion.div>
          )}
          {a.push && at >= STEP_IDS.indexOf("remind") && (
            <motion.div
              key="r"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 12 }}
              className="flex items-center gap-2 rounded-xl border p-3 text-[13px]"
            >
              <GawiIcon name="reminders" active className="size-3.5" /> Reminders on this device
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

export function OnboardingFlow() {
  const me = useMe().data;
  const qc = useQueryClient();
  const { setTheme } = useTheme();
  const [step, setStep] = useState<StepId>("name");
  const [dir, setDir] = useState(1);
  const [saving, setSaving] = useState(false);
  const [a, setA] = useState<Answers>({
    name: "",
    twoFa: "now",
    modules: ["trackers", "tasks", "money", "calendar"],
    habit: HABITS[0]!,
    theme: "system",
    xp: true,
    push: false,
    events: true,
    digest: true,
  });
  // Start from the name made at sign-up (from the email), ready to be replaced.
  const seeded = me?.user.name;
  useEffect(() => {
    if (seeded) setA((x) => (x.name ? x : { ...x, name: seeded }));
  }, [seeded]);
  const set = (patch: Partial<Answers>) => setA((x) => ({ ...x, ...patch }));

  const steps = STEP_IDS.filter((s) => s !== "habit" || a.modules.includes("trackers"));
  const index = steps.indexOf(step);
  const questions = steps.length - 1;
  const go = (to: StepId) => {
    setDir(steps.indexOf(to) > index ? 1 : -1);
    setStep(to);
  };
  const next = () => go(steps[Math.min(index + 1, steps.length - 1)]!);
  const back = () => go(steps[Math.max(index - 1, 0)]!);

  async function togglePush() {
    if (a.push) return set({ push: false });
    // The Mac app shows reminders itself; browser push can't reach it.
    if (inDesktopApp()) return set({ push: true });
    try {
      const info = await call(client.api.notifications.push.$get());
      if (!info.publicKey) throw new Error("Push isn't set up on this server yet.");
      await enablePush(info.publicKey);
      set({ push: true });
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  async function save(finished: boolean) {
    setSaving(true);
    const work: Promise<unknown>[] = [];
    // A name typed before skipping is kept: it was the one thing they told us.
    const name = a.name.trim();
    if (name && name !== me?.user.name) work.push(call(client.api.me.$patch({ json: { name } })));
    if (finished) {
      const personal = me?.workspaces.find((w) => w.kind === "personal");
      if (personal && a.modules.includes("trackers") && a.habit.trim())
        work.push(
          call(
            client.api.w[":workspaceId"].trackers.$post({
              param: { workspaceId: personal.id },
              json: {
                name: a.habit.trim().slice(0, 60),
                type: "yes_no",
                unit: "",
                aggregation: "latest",
                goalValue: null,
                direction: "increase",
                schedule: "daily",
                days: [],
                quickAdd: [],
                icon: "target",
                color: "habit",
                category: "habit",
                presetKey: "habit",
              },
            }),
          ),
        );
      work.push(
        call(client.api.notifications.settings.$get()).then((cur) =>
          call(client.api.notifications.settings.$put({ json: { ...cur, events: a.events, emailDigest: a.digest } })),
        ),
      );
    }
    const results = await Promise.allSettled(work);
    const failed = results.find((r) => r.status === "rejected");
    try {
      await call(
        client.api.me.preferences.$patch({
          json: finished
            ? {
                theme: a.theme,
                showXp: a.xp,
                hiddenModules: MODULES.map((m) => m.id).filter((id) => !a.modules.includes(id)),
                onboarded: true,
              }
            : { onboarded: true },
        }),
      );
    } catch (e) {
      setSaving(false);
      return toast.error((e as Error).message);
    }
    if (failed) toast.error("Some answers didn't save. You can change them in Settings.");
    await qc.invalidateQueries();
    queueSplash("welcome");
    window.location.replace(finished && a.twoFa === "now" ? "/settings/security#two-factor" : "/today");
  }

  const first = a.name.trim().split(/\s+/)[0] ?? "";
  const canNext = step !== "name" || a.name.trim().length > 0;

  let body: ReactNode = null;
  if (step === "name")
    body = (
      <>
        <H>What should we call you?</H>
        <Input
          autoFocus
          aria-label="Your name"
          placeholder="Your name"
          maxLength={60}
          value={a.name}
          onChange={(e) => set({ name: e.target.value })}
          onFocus={(e) => e.currentTarget.select()}
          className="h-14 rounded-xl px-4 text-lg md:text-lg"
        />
        <Sub>It names your private space. Only you see it.</Sub>
      </>
    );
  if (step === "lock")
    body = (
      <>
        <H>Add a second lock?</H>
        <Sub>
          At sign-in we'll also ask for a code from an app on your phone. Then a stolen password alone can't open your
          diary or your money.
        </Sub>
        <Choice
          on={a.twoFa === "now"}
          onClick={() => set({ twoFa: "now" })}
          title="Yes, set it up next"
          hint="Takes a minute with any authenticator app."
        />
        <Choice
          on={a.twoFa === "later"}
          onClick={() => set({ twoFa: "later" })}
          title="Later, in Settings"
          hint="You can turn it on any time under Security."
        />
      </>
    );
  if (step === "modules")
    body = (
      <>
        <H>What will you keep track of?</H>
        <div className="flex flex-wrap gap-2.5">
          {MODULES.map((m) => {
            const on = a.modules.includes(m.id);
            return (
              <Chip
                key={m.id}
                on={on}
                icon={m.icon}
                onClick={() => set({ modules: on ? a.modules.filter((x) => x !== m.id) : [...a.modules, m.id] })}
              >
                {m.label}
              </Chip>
            );
          })}
        </div>
        <Sub>The rest stays out of your sidebar until you want it. Watch it on the right.</Sub>
      </>
    );
  if (step === "habit")
    body = (
      <>
        <H>One small habit to start.</H>
        <div className="flex flex-wrap gap-2.5">
          {HABITS.map((h) => (
            <Chip key={h} on={a.habit === h} onClick={() => set({ habit: h })}>
              {h}
            </Chip>
          ))}
        </div>
        <Input
          aria-label="Or write your own"
          placeholder="Or write your own"
          maxLength={60}
          value={HABITS.includes(a.habit) ? "" : a.habit}
          onChange={(e) => set({ habit: e.target.value })}
          className="h-12 rounded-xl px-4 text-base md:text-base"
        />
      </>
    );
  if (step === "look")
    body = (
      <>
        <H>Make it look like yours.</H>
        <div className="grid grid-cols-3 gap-2.5">
          {(
            [
              ["light", "Light"],
              ["dark", "Dark"],
              ["system", "Match device"],
            ] as const
          ).map(([id, label]) => (
            <Chip
              key={id}
              on={a.theme === id}
              onClick={() => {
                set({ theme: id });
                setTheme(id);
              }}
            >
              <span className="w-full text-center">{label}</span>
            </Chip>
          ))}
        </div>
        <Toggle
          on={a.xp}
          onClick={() => set({ xp: !a.xp })}
          title="Levels and XP"
          hint="Points for the days you keep. Off keeps it plain."
        />
      </>
    );
  if (step === "remind")
    body = (
      <>
        <H>How should we remind you?</H>
        <Toggle
          on={a.push}
          onClick={togglePush}
          title="Push notifications"
          hint="Reminders, bills and events on this device."
        />
        <Toggle
          on={a.events}
          onClick={() => set({ events: !a.events })}
          title="Calendar events"
          hint="30 minutes before they start."
        />
        <Toggle
          on={a.digest}
          onClick={() => set({ digest: !a.digest })}
          title="Morning summary email"
          hint="Around 7:00 AM, only on days with events or bills."
        />
        <Sub>Quiet hours and the rest live in Settings, Notifications.</Sub>
      </>
    );
  if (step === "calendar")
    body = (
      <>
        <H>Bring your calendar?</H>
        <Sub>Soon you'll be able to see your Google Calendar events next to your tasks and habits.</Sub>
        <Choice
          on={false}
          disabled
          onClick={() => {}}
          title="Connect Google Calendar"
          hint="We'll let you know when it's ready."
          badge="Soon"
        />
        <Choice
          on
          onClick={() => {}}
          title="Use Gawi's calendar for now"
          hint="Add events in Calendar. They remind you 30 minutes before."
        />
      </>
    );
  if (step === "done")
    body = (
      <>
        <H>{first ? `Welcome, ${first}.` : "Welcome."}</H>
        <Sub>Your first square is waiting on Today. Fill it, and come back tomorrow for the next one.</Sub>
      </>
    );

  return (
    <div className="relative grid w-full max-w-[1180px] overflow-hidden rounded-2xl border bg-background/85 shadow-[0_24px_60px_-32px_rgba(0,0,0,.25)] backdrop-blur-[2px] lg:grid-cols-[minmax(0,1fr)_560px]">
      <section className="flex min-h-[640px] flex-col p-7 sm:p-12">
        <header className="flex items-center justify-between gap-4">
          <GawiLockup size={28} />
          {step !== "done" && (
            <button
              type="button"
              onClick={() => save(false)}
              disabled={saving}
              className="text-muted-foreground text-sm underline-offset-4 hover:text-foreground hover:underline"
            >
              Skip for now
            </button>
          )}
        </header>
        <form
          className="my-auto grid max-w-[520px] gap-5 py-8"
          onSubmit={(e) => {
            e.preventDefault();
            if (!canNext || saving) return;
            if (step === "done") save(true);
            else next();
          }}
        >
          <span className="text-muted-foreground text-sm">
            {step === "done" ? "All set" : `${index + 1} of ${questions}`}
          </span>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={step}
              initial={{ opacity: 0, x: dir * 28 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: dir * -28 }}
              transition={{ duration: 0.28, ease: [0.2, 0.8, 0.2, 1] }}
              className="grid gap-4"
            >
              {body}
            </motion.div>
          </AnimatePresence>
          <div className="flex gap-2.5 pt-1">
            {index > 0 && step !== "done" && (
              <Button type="button" variant="outline" className="h-12 rounded-xl px-5 text-base" onClick={back}>
                Back
              </Button>
            )}
            <Button
              type="submit"
              disabled={saving}
              className={cn("h-12 rounded-xl px-6 text-base", !canNext && "opacity-50")}
            >
              {saving ? "Saving…" : step === "done" ? "Open Today" : index === questions - 1 ? "Finish" : "Continue"}
            </Button>
          </div>
        </form>
        <div className="flex gap-1.5" aria-hidden="true">
          {Array.from({ length: questions }, (_, i) => (
            <motion.span
              // biome-ignore lint/suspicious/noArrayIndexKey: one bar per question
              key={i}
              animate={{ scaleX: i === index ? 1.15 : 1 }}
              style={i < index || step === "done" ? { backgroundColor: GREENS[i % 4] } : undefined}
              className={cn(
                "h-2 w-6 rounded-sm transition-colors duration-300",
                i === index && step !== "done" ? "bg-foreground" : i >= index && step !== "done" && "bg-muted",
              )}
            />
          ))}
        </div>
      </section>
      <aside className="hidden items-center justify-center border-l bg-muted/40 p-8 lg:flex">
        <Preview a={a} step={step} />
      </aside>
    </div>
  );
}

function H({ children }: { children: ReactNode }) {
  return (
    <h1 className="text-balance font-semibold text-[36px] leading-[1.04] tracking-[-0.04em] sm:text-[48px]">
      {children}
    </h1>
  );
}
function Sub({ children }: { children: ReactNode }) {
  return <p className="text-lg text-muted-foreground">{children}</p>;
}
