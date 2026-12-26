import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { StatusArt, type StatusKind } from "./status-art";

export function Empty({
  icon: _icon,
  kind = "empty",
  title,
  children,
  action,
  bare = false,
}: {
  /** Kept for call sites; empty states now show the habit-grid picture instead. */
  icon?: LucideIcon;
  kind?: StatusKind;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  /** No dashed box: for spots that already sit inside a bordered panel. */
  bare?: boolean;
}) {
  return (
    <div
      className={cn("grid place-items-center gap-3 px-6 py-14 text-center", !bare && "rounded-lg border border-dashed")}
    >
      <StatusArt kind={kind} className="mb-1 w-24" />
      <p className="font-medium">{title}</p>
      {children && <p className="max-w-sm text-muted-foreground text-sm">{children}</p>}
      {action}
    </div>
  );
}
