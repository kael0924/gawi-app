"use client";
import Link from "next/link";
import { GawiIcon, type GawiIconName } from "@/components/brand/gawi-icon";
import { useSidebar } from "@/components/ui/sidebar";
import { cn } from "@/lib/utils";
import { isActive, useCurrentPath } from "./current-path";
import { openQuickLog } from "./quick-log";
import { useWorkspace } from "./workspace-context";

const tab =
  "gi-host flex flex-1 flex-col items-center justify-center gap-1 text-[11px] text-muted-foreground aria-[current=page]:text-foreground";

/** Phone-only bottom navigation (proposal cshell.js tabbar). */
export function TabBar() {
  const pathname = useCurrentPath();
  const { toggleSidebar } = useSidebar();
  const { workspace } = useWorkspace();
  const track =
    (workspace?.kind ?? "personal") === "personal"
      ? { href: "/trackers", label: "Track", icon: "trackers" as const }
      : { href: "/tasks", label: "Tasks", icon: "tasks" as const };
  const main = ["/today", track.href, "/money"];
  const link = (href: string, label: string, icon: GawiIconName) => (
    <Link href={href} className={tab} aria-current={isActive(pathname, href) ? "page" : undefined}>
      <GawiIcon name={icon} active={isActive(pathname, href)} className="size-5" />
      {label}
    </Link>
  );
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-20 flex h-16 border-t bg-background pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      {link("/today", "Today", "today")}
      {link(track.href, track.label, track.icon)}
      <button
        type="button"
        onClick={openQuickLog}
        aria-label="Quick log"
        className="gi-host flex flex-1 items-center justify-center"
      >
        <span className="grid size-10 place-items-center rounded-full bg-primary text-primary-foreground">
          <GawiIcon name="add" className="size-4" />
        </span>
      </button>
      {link("/money", "Money", "money")}
      <button
        type="button"
        onClick={toggleSidebar}
        className={cn(tab)}
        aria-current={main.includes(pathname) ? undefined : "page"}
      >
        <GawiIcon name="more" active={!main.includes(pathname)} className="size-5" />
        More
      </button>
    </nav>
  );
}
