"use client";
import { Flame, Plus } from "lucide-react";
import Link from "next/link";
import { GawiMark } from "@/components/brand/gawi-mark";
import { Button } from "@/components/ui/button";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { openSearch } from "@/features/search/search";
import { SearchTrigger } from "@/features/search/search-palette";
import { useShowXp } from "@/lib/preferences";
import { useProgress } from "@/lib/progress";
import { useCurrentPath } from "./current-path";
import { findItem } from "./nav";
import { NotificationBell } from "./notification-bell";
import { openQuickLog } from "./quick-log";
import { useWorkspace } from "./workspace-context";

export function AppHeader() {
  const pathname = useCurrentPath();
  const { workspace } = useWorkspace();
  const slug = pathname.split("/")[1] ?? "";
  const label = slug === "settings" ? "Settings" : (findItem(slug)?.label ?? "");
  const progress = useProgress().data;
  const showXp = useShowXp();
  const level = progress?.level ?? 1;
  const streak = progress?.streak ?? 0;
  const pctToNext = progress ? Math.round((progress.into / progress.next) * 100) : 0;
  return (
    <header className="sticky top-0 z-10 flex h-[calc(3.25rem+env(safe-area-inset-top))] items-center gap-2 border-b bg-background/95 px-4 pt-[env(safe-area-inset-top)] backdrop-blur supports-[backdrop-filter]:bg-background/80 md:h-14 md:pt-0">
      {/* On phones the bottom bar has the menu ("More") and the log button, so the header leaves them out. */}
      <SidebarTrigger className="-ml-1 hidden md:inline-flex" />
      <nav aria-label="Breadcrumb" className="hidden min-w-0 items-center gap-2 text-sm md:flex">
        <span className="text-muted-foreground">{workspace?.name}</span>
        <span className="text-muted-foreground">/</span>
        <span className="truncate font-medium">{label}</span>
      </nav>
      {/* Phones: every page opens with its own big title, so the bar shows the mark instead of repeating it. */}
      <Link href="/today" aria-label="Gawi, go to Today" className="md:hidden">
        <GawiMark size={26} />
      </Link>
      <span className="flex-1" />
      <SearchTrigger onOpen={openSearch} />
      {showXp && (
        <Link
          href="/progress"
          title={`${streak}-day streak · Level ${level}${progress ? ` · ${progress.into}/${progress.next} XP` : ""}`}
          className="hidden h-8 items-center gap-2 rounded-md border px-2.5 text-sm hover:bg-accent md:flex"
        >
          <Flame className="size-3.5 text-streak" />
          <span className="tabular-nums">{streak}</span>
          <span className="h-3.5 w-px bg-border" />
          <span className="font-medium">Lv {level}</span>
          <span className="h-1.5 w-14 overflow-hidden rounded-full bg-muted">
            <span className="block h-full bg-xp transition-[width]" style={{ width: `${pctToNext}%` }} />
          </span>
          {!!progress?.todayXp && (
            <span className="text-muted-foreground text-xs tabular-nums">+{progress.todayXp} today</span>
          )}
        </Link>
      )}
      <NotificationBell />
      <Button size="sm" onClick={openQuickLog} className="hidden md:inline-flex">
        <Plus />
        Quick log
      </Button>
    </header>
  );
}
