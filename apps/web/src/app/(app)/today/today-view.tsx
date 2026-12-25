"use client";
import { Droplets, ListTodo, Wallet } from "lucide-react";
import { useWorkspace } from "@/components/shell/workspace-context";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useMe } from "@/lib/api";

function greeting(hour: number) {
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

const next = [
  {
    icon: Droplets,
    color: "text-water",
    title: "Trackers",
    body: "Water, weight, sleep, exercise, habits and your own trackers.",
  },
  { icon: Wallet, color: "text-money", title: "Money", body: "Accounts, expenses, bills, loans and savings goals." },
  { icon: ListTodo, color: "text-task", title: "Tasks and notes", body: "Lists, due dates, notes and a daily diary." },
];

export function TodayView() {
  const me = useMe();
  const { workspace } = useWorkspace();
  if (!me.data || !workspace)
    return (
      <div className="mx-auto grid max-w-5xl gap-6">
        <Skeleton className="h-14 w-72" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  // Computed only after the account loads in the browser, never during prerender.
  const tz = me.data.user.timezone ?? "Asia/Manila";
  const now = new Date();
  const hour = Number(
    new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone: tz }).format(now),
  );
  const date = new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    timeZone: tz,
  }).format(now);
  const first = me.data.user.name.split(" ")[0] ?? "";
  return (
    <div className="mx-auto grid max-w-5xl gap-6">
      <div>
        <h1 className="font-semibold text-2xl tracking-tight">
          {greeting(hour)}, {first}
        </h1>
        <p className="mt-1 text-muted-foreground text-sm">
          {date} · {workspace.name}
        </p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Your account is ready</CardTitle>
          <CardDescription>
            Gawi is being built in stages. These modules arrive next, and this page will fill up with your day.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 md:grid-cols-3">
          {next.map((n) => (
            <div key={n.title} className="flex gap-3 rounded-lg border p-3">
              <n.icon className={`mt-0.5 size-4 shrink-0 ${n.color}`} />
              <div>
                <p className="font-medium text-sm">{n.title}</p>
                <p className="text-muted-foreground text-sm">{n.body}</p>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
