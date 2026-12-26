"use client";
import { motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { GawiIcon, type GawiIconName } from "@/components/brand/gawi-icon";
import { useSidebar } from "@/components/ui/sidebar";
import { isActive, useCurrentPath } from "./current-path";
import { openQuickLog } from "./quick-log";
import { useWorkspace } from "./workspace-context";

const tab =
  "gi-host relative flex flex-1 flex-col items-center justify-center gap-1 font-medium text-muted-foreground text-xs transition-transform active:scale-95 aria-[current=page]:text-foreground motion-reduce:active:scale-100";

/** The pill behind the current tab; it slides between tabs, like a native tab bar. */
function Pill({ on }: { on: boolean }) {
  const reduce = useReducedMotion();
  if (!on) return null;
  return (
    <motion.span
      layoutId="tab-pill"
      transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 520, damping: 38 }}
      className="absolute top-1.5 h-8 w-14 rounded-full bg-accent"
    />
  );
}

/** Phone-only bottom navigation (proposal cshell.js tabbar). */
export function TabBar() {
  const pathname = useCurrentPath();
  const { toggleSidebar, openMobile } = useSidebar();
  const { workspace } = useWorkspace();
  const track =
    (workspace?.kind ?? "personal") === "personal"
      ? { href: "/trackers", label: "Track", icon: "trackers" as const }
      : { href: "/tasks", label: "Tasks", icon: "tasks" as const };
  const main = ["/today", track.href, "/money"];
  const onMore = openMobile || !main.some((h) => isActive(pathname, h));
  const link = (href: string, label: string, icon: GawiIconName) => {
    const on = !openMobile && isActive(pathname, href);
    return (
      <Link href={href} className={tab} aria-current={on ? "page" : undefined}>
        <Pill on={on} />
        <GawiIcon name={icon} active={on} className="relative size-5" />
        <span className="relative">{label}</span>
      </Link>
    );
  };
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-20 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur supports-[backdrop-filter]:bg-background/85 md:hidden"
    >
      <div className="flex h-16 px-1">
        {link("/today", "Today", "today")}
        {link(track.href, track.label, track.icon)}
        <button
          type="button"
          onClick={openQuickLog}
          aria-label="Quick log"
          className="gi-host flex flex-1 items-center justify-center transition-transform active:scale-90 motion-reduce:active:scale-100"
        >
          {/* Same corner family as cards: a soft square, not a circle. */}
          <span className="grid size-12 place-items-center rounded-2xl bg-primary text-primary-foreground shadow-sm">
            <GawiIcon name="add" className="size-5" />
          </span>
        </button>
        {link("/money", "Money", "money")}
        <button type="button" onClick={toggleSidebar} className={tab} aria-current={onMore ? "page" : undefined}>
          <Pill on={onMore} />
          <GawiIcon name="more" active={onMore} className="relative size-5" />
          <span className="relative">More</span>
        </button>
      </div>
    </nav>
  );
}
