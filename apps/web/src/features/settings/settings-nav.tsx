"use client";
import {
  Bell,
  Building2,
  ChevronRight,
  Database,
  Gamepad2,
  MessageSquareText,
  Palette,
  Shield,
  User,
} from "lucide-react";
import Link from "next/link";
import { useCurrentPath } from "@/components/shell/current-path";
import { useMe } from "@/lib/api";
import { usePreferences } from "@/lib/preferences";
import { cn } from "@/lib/utils";

export const SETTINGS = [
  { slug: "profile", label: "Profile", icon: User, group: "You" },
  { slug: "appearance", label: "Appearance", icon: Palette, group: "You" },
  { slug: "game", label: "Game & celebrations", icon: Gamepad2, group: "You" },
  { slug: "notifications", label: "Notifications", icon: Bell, group: "You" },
  { slug: "quick-log", label: "Quick log", icon: MessageSquareText, group: "You" },
  { slug: "workspaces", label: "Workspaces", icon: Building2, group: "Account" },
  { slug: "security", label: "Security", icon: Shield, group: "Account" },
  { slug: "data", label: "Data & account", icon: Database, group: "Account" },
] as const;
const GROUPS = ["You", "Account"] as const;

/** Desktop: the menu beside the page. /settings itself shows Profile there. */
export function SettingsMenu() {
  const path = useCurrentPath();
  const active = path === "/settings" ? "profile" : path.split("/")[2];
  return (
    <nav aria-label="Settings" className="grid gap-4">
      {GROUPS.map((g) => (
        <div key={g} className="grid gap-0.5">
          <p className="px-2 pb-1 text-muted-foreground text-xs">{g}</p>
          {SETTINGS.filter((s) => s.group === g).map((s) => (
            <Link
              key={s.slug}
              href={`/settings/${s.slug}`}
              aria-current={active === s.slug ? "page" : undefined}
              className={cn(
                "flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-accent",
                active === s.slug ? "bg-accent font-medium" : "text-fg-2",
              )}
            >
              <s.icon className="size-4 text-muted-foreground" />
              {s.label}
            </Link>
          ))}
        </div>
      ))}
    </nav>
  );
}

const THEME = { light: "Light", dark: "Dark", system: "System" } as const;

/** Phone: /settings is a list; each row opens its page. */
export function SettingsList() {
  const me = useMe().data;
  const p = usePreferences();
  const summary: Record<string, string> = {
    profile: me ? `${me.user.name} · ${me.user.timezone}` : "",
    appearance: `${THEME[p.theme]} theme`,
    game: p.showXp ? `XP on · celebrations ${p.celebrations ? "on" : "off"}` : "XP off",
    notifications: "Push, reminders, quiet hours",
    "quick-log": p.aiAssist ? "Your Gemini key is connected" : "Gemini helper: not connected",
    workspaces: me ? `${me.workspaces.length} workspace${me.workspaces.length === 1 ? "" : "s"}` : "",
    security: "Password, signed-in devices",
    data: "Download your data, delete account",
  };
  return (
    <div className="grid gap-5">
      <h1 className="font-semibold text-2xl tracking-tight">Settings</h1>
      {GROUPS.map((g) => (
        <div key={g} className="grid gap-1.5">
          <p className="px-1 text-muted-foreground text-xs">{g}</p>
          <ul className="divide-y overflow-hidden rounded-xl border bg-card">
            {SETTINGS.filter((s) => s.group === g).map((s) => (
              <li key={s.slug}>
                <Link href={`/settings/${s.slug}`} className="flex items-center gap-3 px-4 py-3 hover:bg-accent">
                  <s.icon className="size-4 text-muted-foreground" />
                  <span className="grid min-w-0 flex-1">
                    <span className="font-medium text-sm">{s.label}</span>
                    <span className="truncate text-muted-foreground text-xs">{summary[s.slug]}</span>
                  </span>
                  <ChevronRight className="size-4 text-muted-foreground" />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
