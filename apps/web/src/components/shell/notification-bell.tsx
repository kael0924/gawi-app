"use client";
import { Bell } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useInbox, useMarkRead } from "@/features/reminders/api";
import { useWorkspace } from "./workspace-context";

function when(iso: string) {
  const d = new Date(iso);
  const mins = Math.round((Date.now() - d.getTime()) / 60_000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins} min ago`;
  const sameDay = new Date().toDateString() === d.toDateString();
  const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  return sameDay ? time : `${d.toLocaleDateString("en-US", { month: "short", day: "numeric" })}, ${time}`;
}

export function NotificationBell() {
  const inbox = useInbox();
  const read = useMarkRead();
  const router = useRouter();
  const { workspace, workspaces, setWorkspaceId } = useWorkspace();
  const [open, setOpen] = useState(false);
  const unread = inbox.data?.unread ?? 0;
  const items = inbox.data?.items ?? [];
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          size="icon"
          variant="ghost"
          className="relative size-8"
          aria-label={unread ? `Reminders, ${unread} unread` : "Reminders"}
        >
          <Bell />
          {unread > 0 && (
            <span className="absolute top-0.5 right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-foreground px-1 font-medium font-mono text-[10px] text-background tabular-nums">
              {unread > 9 ? "9+" : unread}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(22rem,calc(100vw-1.5rem))] gap-0 p-0">
        <div className="flex items-center justify-between border-b px-4 py-2.5">
          <span className="font-medium text-sm">Reminders</span>
          {unread > 0 && (
            <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => read.mutate(undefined)}>
              Mark all read
            </Button>
          )}
        </div>
        {items.length === 0 ? (
          <p className="px-4 py-6 text-center text-muted-foreground text-sm">
            Nothing yet. Reminders you set on tasks and trackers, and bills coming due, show here.
          </p>
        ) : (
          <ul className="max-h-96 overflow-y-auto py-1">
            {items.map((n) => (
              <li key={n.id}>
                <button
                  type="button"
                  className="flex w-full gap-3 px-4 py-2.5 text-left hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
                  onClick={() => {
                    if (!n.readAt) read.mutate([n.id]);
                    setOpen(false);
                    // A reminder from another workspace opens there, so the task or bill is found.
                    if (
                      n.workspaceId &&
                      n.workspaceId !== workspace?.id &&
                      workspaces.some((x) => x.id === n.workspaceId)
                    )
                      setWorkspaceId(n.workspaceId);
                    router.push(n.url.startsWith("/") && !n.url.startsWith("//") ? n.url : "/today");
                  }}
                >
                  <span
                    className={`mt-1.5 size-1.5 shrink-0 rounded-full ${n.readAt ? "bg-transparent" : "bg-foreground"}`}
                    aria-hidden
                  />
                  <span className="grid min-w-0 flex-1 gap-0.5">
                    <span className={`truncate text-sm ${n.readAt ? "" : "font-medium"}`}>
                      {n.title}
                      {!n.readAt && <span className="sr-only"> (unread)</span>}
                    </span>
                    {n.body && <span className="truncate text-muted-foreground text-xs">{n.body}</span>}
                  </span>
                  <span className="shrink-0 text-muted-foreground text-xs">{when(n.fireAt)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="border-t px-4 py-2">
          <Link
            href="/settings/notifications"
            onClick={() => setOpen(false)}
            className="text-muted-foreground text-xs hover:text-foreground"
          >
            Notification settings
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}
