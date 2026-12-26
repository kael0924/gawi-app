"use client";
import { Check, ChevronsUpDown, LogOut, Monitor, Moon, Plus, Settings, Sun } from "lucide-react";
import { LayoutGroup, motion } from "motion/react";
import Link from "next/link";
import { useTheme } from "next-themes";
import { useState } from "react";
import { GawiIcon, type GawiIconName } from "@/components/brand/gawi-icon";
import { GawiTile } from "@/components/brand/gawi-mark";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import { CreateWorkspaceDialog } from "@/features/workspaces/create-workspace";
import type { Me } from "@/lib/api";
import { useHiddenModules, useSetTheme, useShowXp } from "@/lib/preferences";
import { signOutAndLeave } from "@/lib/sign-out";
import { isActive, useCurrentPath } from "./current-path";
import { NAV } from "./nav";
import { useWorkspace } from "./workspace-context";

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

function WorkspaceSwitcher() {
  const { workspace, workspaces, setWorkspaceId } = useWorkspace();
  const [creating, setCreating] = useState(false);
  if (!workspace) return <Skeleton className="h-12 w-full" />;
  const personal = workspace.kind === "personal";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <SidebarMenuButton size="lg" className="data-[state=open]:bg-sidebar-accent">
          {personal ? (
            <GawiTile size={32} />
          ) : (
            <span className="grid size-8 place-items-center rounded-lg bg-primary font-semibold text-primary-foreground text-sm">
              {workspace.name[0]?.toUpperCase()}
            </span>
          )}
          <span className="grid flex-1 text-left leading-tight">
            <span className="truncate font-medium">{workspace.name}</span>
            <span className="truncate text-muted-foreground text-xs">
              {personal ? "Private workspace" : "Shared workspace"}
            </span>
          </span>
          <ChevronsUpDown className="ml-auto size-4 text-muted-foreground" />
        </SidebarMenuButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-60">
        <DropdownMenuLabel className="text-muted-foreground text-xs">Workspaces</DropdownMenuLabel>
        {workspaces.map((w) => (
          <DropdownMenuItem key={w.id} onSelect={() => setWorkspaceId(w.id)}>
            <span className="flex-1 truncate">{w.name}</span>
            {w.id === workspace.id && <Check className="size-4" />}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => setCreating(true)}>
          <Plus /> New shared workspace
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/settings/workspaces">
            <Settings /> Manage workspaces
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
      <CreateWorkspaceDialog open={creating} onOpenChange={setCreating} />
    </DropdownMenu>
  );
}

export function UserMenu({ user }: { user?: Me["user"] }) {
  const { theme } = useTheme();
  const setTheme = useSetTheme();
  if (!user) return <Skeleton className="h-12 w-full" />;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <SidebarMenuButton size="lg" className="data-[state=open]:bg-sidebar-accent">
          <span className="grid size-8 place-items-center rounded-full border bg-muted font-semibold text-fg-2 text-xs">
            {initials(user.name)}
          </span>
          <span className="grid flex-1 text-left leading-tight">
            <span className="truncate font-medium">{user.name}</span>
            <span className="truncate text-muted-foreground text-xs">{user.email}</span>
          </span>
          <ChevronsUpDown className="ml-auto size-4 text-muted-foreground" />
        </SidebarMenuButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" side="top" className="w-60">
        <DropdownMenuLabel className="text-muted-foreground text-xs">Theme</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={theme} onValueChange={(v) => setTheme(v as "light" | "dark" | "system")}>
          <DropdownMenuRadioItem value="light">
            <Sun /> Light
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="dark">
            <Moon /> Dark
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="system">
            <Monitor /> System
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={signOutAndLeave}>
          <LogOut /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * One sidebar link. The active page gets a highlight that slides from the last active item (shared layout),
 * and its icon pops into habit greens.
 */
function NavLink({ href, label, icon, active }: { href: string; label: string; icon: GawiIconName; active: boolean }) {
  return (
    <SidebarMenuItem>
      {active && (
        <motion.span
          layoutId="nav-active"
          aria-hidden="true"
          className="absolute inset-0 rounded-md bg-sidebar-accent"
          transition={{ type: "spring", stiffness: 520, damping: 40, mass: 0.8 }}
        />
      )}
      <SidebarMenuButton
        asChild
        isActive={active}
        className="gi-host relative h-9 gap-2.5 transition-[background-color,color,padding] duration-150 hover:pl-3 data-[active=true]:bg-transparent data-[active=true]:hover:pl-2 [&_svg]:size-[18px]"
      >
        <Link href={href}>
          <GawiIcon name={icon} active={active} />
          <span>{label}</span>
        </Link>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

export function AppSidebar({ user }: { user?: Me["user"] }) {
  const pathname = useCurrentPath();
  const { workspace } = useWorkspace();
  const personal = (workspace?.kind ?? "personal") === "personal";
  const showXp = useShowXp();
  const hidden = useHiddenModules();
  return (
    <Sidebar collapsible="offcanvas">
      <SidebarHeader className="px-3 pt-3">
        <SidebarMenu>
          <SidebarMenuItem>
            <WorkspaceSwitcher />
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <LayoutGroup id="sidebar-nav">
        <SidebarContent>
          {NAV.map(({ group, items }) => {
            const visible = items.filter(
              (i) => (personal || !i.personalOnly) && (showXp || i.slug !== "progress") && !hidden.includes(i.slug),
            );
            if (!visible.length) return null;
            return (
              <SidebarGroup key={group} className="px-3 py-1">
                <SidebarGroupLabel>{group}</SidebarGroupLabel>
                <SidebarMenu>
                  {visible.map((item) => (
                    <NavLink
                      key={item.slug}
                      href={`/${item.slug}`}
                      label={item.label}
                      icon={item.icon}
                      active={isActive(pathname, `/${item.slug}`)}
                    />
                  ))}
                </SidebarMenu>
              </SidebarGroup>
            );
          })}
        </SidebarContent>
        <SidebarFooter className="px-3 pb-3">
          <SidebarMenu>
            <NavLink href="/settings" label="Settings" icon="settings" active={isActive(pathname, "/settings")} />
            <SidebarMenuItem>
              <UserMenu user={user} />
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarFooter>
      </LayoutGroup>
    </Sidebar>
  );
}
