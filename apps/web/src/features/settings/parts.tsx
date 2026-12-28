"use client";
import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";

/** Page heading; on phones it carries the way back to the Settings list. */
export function SettingsHeader({ title, description }: { title: string; description: string }) {
  return (
    <div>
      <Link
        href="/settings"
        className="mb-2 inline-flex items-center gap-1 text-muted-foreground text-sm hover:text-foreground md:hidden"
      >
        <ChevronLeft className="size-4" /> Settings
      </Link>
      <h1 className="font-semibold text-2xl tracking-tight">{title}</h1>
      <p className="text-muted-foreground text-sm">{description}</p>
    </div>
  );
}

export function Section({
  title,
  description,
  children,
  footer,
}: {
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <Card className="gap-0 p-0">
      <div className="px-5 pt-4 pb-2">
        <h2 className="font-medium">{title}</h2>
        {description && <p className="text-muted-foreground text-sm">{description}</p>}
      </div>
      <div className="divide-y">{children}</div>
      {footer && <div className="flex justify-end gap-2 border-t px-5 py-3">{footer}</div>}
    </Card>
  );
}

/**
 * A label, one line on what it does, and its control on the right (below on narrow screens). `children` go under
 * the hint, in the label's column (a list of devices, say).
 */
export function Row({
  label,
  hint,
  control,
  htmlFor,
  muted,
  children,
}: {
  label: ReactNode;
  hint?: ReactNode;
  control: ReactNode;
  htmlFor?: string;
  muted?: boolean;
  children?: ReactNode;
}) {
  return (
    <div
      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 py-3.5"
      data-muted={muted || undefined}
    >
      {/* Muted rows grey the label instead of fading the whole row, so the hint stays readable. */}
      <div className="min-w-0 flex-1 basis-60">
        <label htmlFor={htmlFor} className={`font-medium text-sm ${muted ? "text-muted-foreground" : ""}`}>
          {label}
        </label>
        {hint && <p className="text-muted-foreground text-sm">{hint}</p>}
        {children}
      </div>
      <div className="ml-auto flex items-center gap-2">{control}</div>
    </div>
  );
}
