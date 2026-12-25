import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { StatusArt, type StatusKind } from "./status-art";

export function Empty({
  icon: _icon,
  kind = "empty",
  title,
  children,
  action,
}: {
  /** Kept for call sites; empty states now show the habit-grid picture instead. */
  icon?: LucideIcon;
  kind?: StatusKind;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="grid place-items-center gap-3 rounded-lg border border-dashed px-6 py-14 text-center">
      <StatusArt kind={kind} className="mb-1 w-24" />
      <p className="font-medium">{title}</p>
      {children && <p className="max-w-sm text-muted-foreground text-sm">{children}</p>}
      {action}
    </div>
  );
}
