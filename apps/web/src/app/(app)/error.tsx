"use client";
import { useEffect, useSyncExternalStore } from "react";
import { StatusPanel } from "@/components/common/status-art";
import { Button } from "@/components/ui/button";
import { useOnline } from "@/lib/use-online";

export default function AppError({ error, retry }: { error: unknown; retry: () => void }) {
  const online = useOnline();
  useEffect(() => console.error(error), [error]);
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  const offline = mounted && !online;
  return (
    <div className="mx-auto w-full max-w-lg py-10">
      <StatusPanel
        kind={offline ? "offline" : "error"}
        title={offline ? "You're offline" : "Something went wrong"}
        action={<Button onClick={() => retry()}>Try again</Button>}
      >
        {offline
          ? "This page needs the internet. It loads again once you're back online."
          : "This page hit a problem. Try again, and if it keeps happening, reload the app."}
      </StatusPanel>
    </div>
  );
}
