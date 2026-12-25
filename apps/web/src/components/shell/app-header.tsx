"use client";
import { Flame, Plus } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { findItem } from "./nav";
import { useWorkspace } from "./workspace-context";

export const openQuickLog = () =>
  toast("Quick log arrives with trackers", {
    description: "Water, meals, expenses and more are coming in the next phase.",
  });

export function AppHeader() {
  const pathname = usePathname();
  const { workspace } = useWorkspace();
  const slug = pathname.split("/")[1] ?? "";
  const label = slug === "settings" ? "Settings" : (findItem(slug)?.label ?? "");
  // Game layer arrives in Phase 1b; a new account starts at level 1 with no streak.
  const level = 1;
  const streak = 0;
  return (
    <header className="sticky top-0 z-10 flex h-14 items-center gap-2 border-b bg-background/95 px-3 backdrop-blur supports-[backdrop-filter]:bg-background/80 md:px-4">
      <SidebarTrigger className="-ml-1" />
      <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2 text-sm">
        <span className="hidden text-muted-foreground md:inline">{workspace?.name}</span>
        <span className="hidden text-muted-foreground md:inline">/</span>
        <span className="truncate font-medium">{label}</span>
      </nav>
      <span className="flex-1" />
      <Link
        href="/progress"
        title={`${streak}-day streak · Level ${level}`}
        className="hidden h-8 items-center gap-2 rounded-md border px-2.5 text-sm hover:bg-accent md:flex"
      >
        <Flame className="size-3.5 text-streak" />
        <span className="font-mono tabular-nums">{streak}</span>
        <span className="h-3.5 w-px bg-border" />
        <span className="font-medium">Lv {level}</span>
        <span className="h-1.5 w-14 overflow-hidden rounded-full bg-muted">
          <span className="block h-full w-0 bg-xp" />
        </span>
      </Link>
      <Button size="sm" onClick={openQuickLog}>
        <Plus />
        <span className="hidden md:inline">Quick log</span>
        <span className="md:hidden">Log</span>
      </Button>
    </header>
  );
}
