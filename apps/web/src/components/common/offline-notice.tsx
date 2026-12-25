"use client";
import { useOnline } from "@/lib/use-online";
import { StatusArt } from "./status-art";

/** A small card in the corner while the browser is offline. */
export function OfflineNotice() {
  const online = useOnline();
  if (online) return null;
  return (
    <div
      role="status"
      className="fixed inset-x-3 bottom-20 z-50 mx-auto flex max-w-sm items-center gap-3 rounded-lg border bg-background p-3 shadow-lg md:right-4 md:bottom-4 md:left-auto"
    >
      <StatusArt kind="offline" className="w-12 shrink-0" />
      <div className="text-sm">
        <p className="font-medium">You're offline</p>
        <p className="text-muted-foreground">Changes won't save until you're back online.</p>
      </div>
    </div>
  );
}
