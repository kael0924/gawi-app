"use client";
import { XIcon } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";

/** Dialog on desktop, bottom sheet on phone (UX review §A). */
export function ResponsiveDialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  dirty = false,
  guard = false,
  discardLabel = "Discard changes?",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  /** When the form has unsaved typing: closing by swipe, Esc or a tap outside asks first. */
  dirty?: boolean;
  /** Simpler than `dirty`: ask before closing once anything has been typed in the dialog. */
  guard?: boolean;
  discardLabel?: string;
}) {
  const mobile = useIsMobile();
  const [asking, setAsking] = useState(false);
  const [typed, setTyped] = useState(false);
  useEffect(() => {
    if (open) setTyped(false);
  }, [open]);
  const onInput = guard ? () => setTyped(true) : undefined;
  const change = (o: boolean) => {
    if (!o && (dirty || typed)) setAsking(true);
    else onOpenChange(o);
  };
  const confirm = (
    <ConfirmDialog
      open={asking}
      onOpenChange={setAsking}
      title={discardLabel}
      description="What you typed here will be lost."
      confirmLabel="Discard"
      onConfirm={() => {
        setAsking(false);
        onOpenChange(false);
      }}
    />
  );
  if (mobile)
    return (
      <>
        <Drawer open={open} onOpenChange={change}>
          <DrawerContent>
            <DrawerHeader className="relative pr-14 text-left group-data-[vaul-drawer-direction=bottom]/drawer-content:text-left">
              {/* A visible way out: not everyone knows a sheet can be swiped down. */}
              <button
                type="button"
                onClick={() => change(false)}
                aria-label="Close"
                className="absolute top-2 right-2 grid size-11 place-items-center rounded-full text-muted-foreground active:bg-accent"
              >
                <XIcon className="size-5" />
              </button>
              <DrawerTitle>{title}</DrawerTitle>
              {description && <DrawerDescription>{description}</DrawerDescription>}
            </DrawerHeader>
            <div
              className={cn(
                "min-h-0 flex-1 overflow-y-auto overscroll-contain px-4",
                !footer && "pb-[max(1rem,env(safe-area-inset-bottom))] group-data-keyboard/drawer-content:pb-4",
              )}
              data-vaul-no-drag
              onInput={onInput}
            >
              {children}
            </div>
            {footer && <DrawerFooter>{footer}</DrawerFooter>}
          </DrawerContent>
        </Drawer>
        {confirm}
      </>
    );
  return (
    <>
      <Dialog open={open} onOpenChange={change}>
        {/* Never taller than the screen: the title and buttons stay put and the middle scrolls (long goal step lists). */}
        <DialogContent className="flex max-h-[calc(100svh-2rem)] flex-col sm:max-w-lg">
          <DialogHeader className="shrink-0">
            <DialogTitle>{title}</DialogTitle>
            {description && <DialogDescription>{description}</DialogDescription>}
          </DialogHeader>
          {/* Padding and matching negative margin keep focus rings from being clipped by the scroll area. */}
          <div className="-mx-4 -my-1 min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-1" onInput={onInput}>
            {children}
          </div>
          {footer && <DialogFooter className="shrink-0">{footer}</DialogFooter>}
        </DialogContent>
      </Dialog>
      {confirm}
    </>
  );
}
