import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

export function Empty({
  icon: Icon,
  title,
  children,
  action,
}: {
  icon: LucideIcon;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="grid place-items-center gap-3 rounded-lg border border-dashed px-6 py-14 text-center">
      <Icon className="size-5 text-muted-foreground" />
      <p className="font-medium">{title}</p>
      {children && <p className="max-w-sm text-muted-foreground text-sm">{children}</p>}
      {action}
    </div>
  );
}
