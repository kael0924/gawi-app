"use client";
// Choose a square picture: profile photos and workspace pictures. The photo is cropped to a centred square and
// redrawn at 512px in the browser before upload. While it uploads, the 3 × 3 grid fills over the preview.
import { useQueryClient } from "@tanstack/react-query";
import { motion } from "motion/react";
import { type ReactNode, useRef, useState } from "react";
import { toast } from "sonner";
import { GawiIcon } from "@/components/brand/gawi-icon";
import { Button } from "@/components/ui/button";
import { squareImage } from "@/lib/images";
import { sendFile } from "./api";
import { FillGrid } from "./attachments";

export function PicturePicker({
  preview,
  hasPicture,
  url,
  onRemove,
  hint,
  label = "Upload photo",
}: {
  /** The avatar or mark to show; re-rendered from fresh data after upload. */
  preview: ReactNode;
  hasPicture: boolean;
  /** Where to POST the file. */
  url: string;
  onRemove: () => Promise<unknown>;
  hint: ReactNode;
  label?: string;
}) {
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [removing, setRemoving] = useState(false);

  const pick = async (file?: File) => {
    if (!file) return;
    setProgress(0);
    try {
      const square = await squareImage(file, 512);
      await sendFile(url, square, setProgress);
      await qc.invalidateQueries();
      toast.success("Picture updated");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setProgress(null);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-4">
      <motion.button
        type="button"
        whileHover={{ scale: 1.04 }}
        whileTap={{ scale: 0.96 }}
        onClick={() => input.current?.click()}
        className="relative shrink-0 rounded-full focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2"
        aria-label={label}
        disabled={progress !== null}
      >
        {preview}
        {progress !== null && (
          <span className="absolute inset-0 grid place-items-center rounded-[inherit] bg-background/80">
            <FillGrid progress={progress} />
          </span>
        )}
      </motion.button>
      <div className="grid min-w-0 flex-1 basis-52 gap-2">
        <p className="text-muted-foreground text-sm">{hint}</p>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="gi-host gap-2"
            onClick={() => input.current?.click()}
            disabled={progress !== null}
          >
            <GawiIcon name="photo" className="size-4" />
            {hasPicture ? "Change" : label}
          </Button>
          {hasPicture && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={removing || progress !== null}
              onClick={async () => {
                setRemoving(true);
                try {
                  await onRemove();
                  await qc.invalidateQueries();
                } catch (e) {
                  toast.error((e as Error).message);
                } finally {
                  setRemoving(false);
                }
              }}
            >
              Remove
            </Button>
          )}
        </div>
      </div>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
        hidden
        onChange={(e) => {
          pick(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
    </div>
  );
}
