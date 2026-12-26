"use client";
import { Download, Share2 } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { ResponsiveDialog } from "@/components/common/responsive-dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

/**
 * Share the review as a picture made on the server (app/share/review). Money amounts stay out unless switched on,
 * so a screenshot-and-post never leaks them by accident.
 */
export function ShareReviewDialog({
  open,
  onOpenChange,
  ws,
  from,
  to,
  name,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  ws: string;
  from: string;
  to: string;
  name: string;
}) {
  const ids = { money: useId() };
  const [money, setMoney] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [loaded, setLoaded] = useState(false);
  const [canShare, setCanShare] = useState(false);
  const [busy, setBusy] = useState(false);
  const src = `/share/review?${new URLSearchParams({ ws, from, to, theme, ...(money ? { money: "1" } : {}) })}`;
  const file = `gawi-${name.toLowerCase().replace(/\s+/g, "-")}.png`;
  // A new picture is loading whenever the options change.
  const [shown, setShown] = useState(src);
  if (shown !== src) {
    setShown(src);
    setLoaded(false);
  }
  useEffect(() => setCanShare(typeof navigator !== "undefined" && "canShare" in navigator), []);

  const share = async () => {
    setBusy(true);
    try {
      const blob = await (await fetch(src)).blob();
      const f = new File([blob], file, { type: "image/png" });
      if (navigator.canShare?.({ files: [f] })) await navigator.share({ files: [f], title: name });
      else {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = file;
        a.click();
        URL.revokeObjectURL(a.href);
      }
    } catch {
      // Closing the share sheet throws; nothing to report.
    } finally {
      setBusy(false);
    }
  };

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Share as image"
      description="A picture of your review to post or send. Money amounts are left out unless you turn them on."
      footer={
        <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" asChild>
            <a href={src} download={file}>
              <Download /> Download
            </a>
          </Button>
          {canShare && (
            <Button onClick={share} disabled={busy}>
              <Share2 /> Share
            </Button>
          )}
        </div>
      }
    >
      <div className="grid gap-4 pb-4">
        <div className="relative mx-auto aspect-[4/5] w-full max-w-72 overflow-hidden rounded-lg border">
          {!loaded && <Skeleton className="absolute inset-0" />}
          {/* biome-ignore lint/performance/noImgElement: a generated PNG from our own route, not a static asset */}
          <img src={src} alt={`Preview of ${name}`} className="size-full object-cover" onLoad={() => setLoaded(true)} />
        </div>
        <div className="flex items-center justify-between gap-3">
          <Label htmlFor={ids.money}>Show money saved</Label>
          <Switch id={ids.money} checked={money} onCheckedChange={setMoney} />
        </div>
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm">Look</span>
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            value={theme}
            onValueChange={(v) => v && setTheme(v as "light" | "dark")}
            aria-label="Picture colours"
          >
            <ToggleGroupItem value="light" className="px-3">
              Light
            </ToggleGroupItem>
            <ToggleGroupItem value="dark" className="px-3">
              Dark
            </ToggleGroupItem>
          </ToggleGroup>
        </div>
      </div>
    </ResponsiveDialog>
  );
}
