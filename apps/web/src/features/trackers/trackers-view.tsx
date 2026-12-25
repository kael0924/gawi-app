"use client";
import { Plus, Target } from "lucide-react";
import { useState } from "react";
import { Empty } from "@/components/common/empty";
import { PersonalOnly } from "@/components/common/personal-only";
import { useWorkspace } from "@/components/shell/workspace-context";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useShowXp } from "@/lib/preferences";
import { type TrackerCard as T, useTrackers } from "./api";
import { GROUPS } from "./display";
import { LogDialog } from "./log-dialog";
import { TrackerCard } from "./tracker-card";
import { TrackerForm } from "./tracker-form";

export function TrackersView() {
  const showXp = useShowXp();
  const { workspace } = useWorkspace();
  const personal = workspace?.kind === "personal";
  const ws = workspace?.id;
  const q = useTrackers(ws, personal);
  const [logging, setLogging] = useState<T | null>(null);
  const [creating, setCreating] = useState(false);

  if (workspace && !personal)
    return (
      <Page>
        <PersonalOnly what="Trackers" />
      </Page>
    );

  return (
    <Page
      action={
        ws && (
          <Button size="sm" onClick={() => setCreating(true)}>
            <Plus /> New tracker
          </Button>
        )
      }
    >
      {q.isPending || !ws ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-3">
          {Array.from({ length: 6 }, (_, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: static skeletons
            <Skeleton key={i} className="h-[178px] rounded-xl" />
          ))}
        </div>
      ) : q.isError ? (
        <Empty
          icon={Target}
          title="Couldn't load trackers"
          action={
            <Button size="sm" variant="outline" onClick={() => q.refetch()}>
              Try again
            </Button>
          }
        >
          {q.error.message}
        </Empty>
      ) : q.data.length === 0 ? (
        <Empty
          icon={Target}
          title="Nothing tracked yet"
          action={
            <Button size="sm" onClick={() => setCreating(true)}>
              <Plus /> Add your first tracker
            </Button>
          }
        >
          Start with water, sleep or a habit.{showXp && " Each log earns XP, and meeting a daily goal earns more."}
        </Empty>
      ) : (
        <div className="grid gap-6">
          {GROUPS.map((g) => {
            const items = q.data.filter((t) => t.category === g.key);
            if (!items.length) return null;
            return (
              <section key={g.key} aria-labelledby={`grp-${g.key}`}>
                <h2 id={`grp-${g.key}`} className="mb-2.5 font-medium text-muted-foreground text-sm">
                  {g.label}
                </h2>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(240px,1fr))]">
                  {items.map((t) => (
                    <TrackerCard key={t.id} ws={ws} t={t} onLog={setLogging} />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}
      {ws && (
        <>
          <LogDialog
            ws={ws}
            tracker={logging}
            last={logging?.latest?.value}
            open={!!logging}
            onOpenChange={(o) => !o && setLogging(null)}
          />
          <TrackerForm ws={ws} open={creating} onOpenChange={setCreating} />
        </>
      )}
    </Page>
  );
}

function Page({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="mx-auto grid w-full max-w-5xl gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-semibold text-2xl tracking-tight">Trackers</h1>
          <p className="text-muted-foreground text-sm">Health, habits and skills you measure about yourself.</p>
        </div>
        {action}
      </div>
      {children}
    </div>
  );
}
