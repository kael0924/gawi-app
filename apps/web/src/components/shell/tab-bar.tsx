"use client";
import { Ellipsis, House, ListTodo, Plus, Target, Wallet } from "lucide-react";
import Link from "next/link";
import { useSidebar } from "@/components/ui/sidebar";
import { cn } from "@/lib/utils";
import { openQuickLog } from "./app-header";
import { isActive, useCurrentPath } from "./current-path";
import { useWorkspace } from "./workspace-context";

const tab =
  "flex flex-1 flex-col items-center justify-center gap-1 text-[11px] text-muted-foreground aria-[current=page]:text-foreground";

/** Phone-only bottom navigation (proposal cshell.js tabbar). */
export function TabBar() {
  const pathname = useCurrentPath();
  const { toggleSidebar } = useSidebar();
  const { workspace } = useWorkspace();
  const track =
    (workspace?.kind ?? "personal") === "personal"
      ? { href: "/trackers", label: "Track", icon: Target }
      : { href: "/tasks", label: "Tasks", icon: ListTodo };
  const main = ["/today", track.href, "/money"];
  const link = (href: string, label: string, Icon: typeof House) => (
    <Link href={href} className={tab} aria-current={isActive(pathname, href) ? "page" : undefined}>
      <Icon className="size-5" />
      {label}
    </Link>
  );
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-20 flex h-16 border-t bg-background pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      {link("/today", "Today", House)}
      {link(track.href, track.label, track.icon)}
      <button
        type="button"
        onClick={openQuickLog}
        aria-label="Quick log"
        className="flex flex-1 items-center justify-center"
      >
        <span className="grid size-10 place-items-center rounded-full bg-primary text-primary-foreground">
          <Plus className="size-5" />
        </span>
      </button>
      {link("/money", "Money", Wallet)}
      <button
        type="button"
        onClick={toggleSidebar}
        className={cn(tab)}
        aria-current={main.includes(pathname) ? undefined : "page"}
      >
        <Ellipsis className="size-5" />
        More
      </button>
    </nav>
  );
}
