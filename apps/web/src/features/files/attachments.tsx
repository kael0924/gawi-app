"use client";
// Photos and PDFs on a note, diary day or task. Photos are shrunk in the browser first (lib/images.ts); each
// upload shows as a little 3 × 3 grid filling with green, then pops into place. Click a photo to view it large
// (arrow keys move between them). Drop files anywhere on the panel.
import type { AttachTarget } from "@gawi/validation";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { GawiIcon } from "@/components/brand/gawi-icon";
import { useWorkspace } from "@/components/shell/workspace-context";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { shrinkImage } from "@/lib/images";
import { cn } from "@/lib/utils";
import { type StoredFile, useAddAttachment, useAttachments, useRemoveAttachment } from "./api";

const ACCEPT = "image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf";
const MAX = 4 * 1024 * 1024;
const isImage = (f: { contentType: string }) => f.contentType.startsWith("image/");
export const fileSize = (n: number) =>
  n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`;

type Pending = { key: string; name: string; progress: number };

/** Nine squares lighting up in order as the upload goes. */
export function FillGrid({ progress }: { progress: number }) {
  const lit = Math.round(progress * 9);
  return (
    <div className="grid grid-cols-3 gap-1" aria-hidden="true">
      {Array.from({ length: 9 }, (_, i) => (
        <motion.span
          // biome-ignore lint/suspicious/noArrayIndexKey: nine fixed squares
          key={i}
          animate={{ scale: i < lit ? 1 : 0.7, backgroundColor: i < lit ? "#39d353" : "var(--muted)" }}
          transition={{ type: "spring", stiffness: 500, damping: 26 }}
          className="size-3.5 rounded-[3px]"
        />
      ))}
    </div>
  );
}

export function Attachments({
  ws,
  target,
  id,
  canEdit: canEditProp,
  className,
}: {
  ws: string;
  target: AttachTarget;
  id: string;
  canEdit?: boolean;
  className?: string;
}) {
  const role = useWorkspace().workspace?.role ?? "viewer";
  const canEdit = canEditProp ?? !role.split(",").every((r) => r.trim() === "viewer");
  const files = useAttachments(ws, target, id);
  const add = useAddAttachment(ws, target, id);
  const remove = useRemoveAttachment(ws, target, id);
  const [pending, setPending] = useState<Pending[]>([]);
  const [over, setOver] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = files.data ?? [];
  const photos = list.filter(isImage);

  const upload = useCallback(
    async (picked: File[]) => {
      for (const raw of picked) {
        const okType = raw.type.startsWith("image/") || raw.type === "application/pdf";
        if (!okType) {
          toast.error(`${raw.name}: add a photo or a PDF`);
          continue;
        }
        const key = crypto.randomUUID();
        setPending((p) => [...p, { key, name: raw.name, progress: 0 }]);
        try {
          const file = await shrinkImage(raw);
          if (file.size > MAX) throw new Error(`${raw.name} is over 4 MB`);
          await add(file, (progress) => setPending((p) => p.map((x) => (x.key === key ? { ...x, progress } : x))));
        } catch (e) {
          toast.error((e as Error).message);
        } finally {
          setPending((p) => p.filter((x) => x.key !== key));
        }
      }
    },
    [add],
  );

  if (!canEdit && list.length === 0) return null;

  return (
    <section
      aria-label="Photos and files"
      className={cn(
        "-m-1 grid gap-3 rounded-xl border border-transparent p-1 transition-colors",
        over && "border-habit border-dashed bg-habit/5",
        className,
      )}
      onDragOver={(e) => {
        if (!canEdit || !e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false);
      }}
      onDrop={(e) => {
        if (!canEdit) return;
        e.preventDefault();
        setOver(false);
        upload([...e.dataTransfer.files]);
      }}
    >
      <div className="flex items-center justify-between gap-3">
        <span className="text-muted-foreground text-sm">
          {over ? "Drop to add" : list.length ? `Photos and files · ${list.length}` : "Photos and files"}
        </span>
        {canEdit && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="gi-host gap-2"
            onClick={() => input.current?.click()}
            disabled={pending.length > 0 && pending.length >= 5}
          >
            <GawiIcon name="photo" className="size-4" />
            Add
          </Button>
        )}
        <input
          ref={input}
          type="file"
          accept={ACCEPT}
          multiple
          hidden
          onChange={(e) => {
            upload([...(e.target.files ?? [])]);
            e.target.value = "";
          }}
        />
      </div>

      {list.length === 0 && pending.length === 0 && canEdit ? (
        <button
          type="button"
          onClick={() => input.current?.click()}
          className="gi-host flex items-center gap-3 rounded-xl border border-dashed px-4 py-3 text-left text-muted-foreground text-sm transition-colors hover:border-foreground/30 hover:text-foreground"
        >
          <GawiIcon name="photo" className="size-5" />
          Drop a photo or PDF here, or choose one. Up to 4 MB each.
        </button>
      ) : (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(96px,1fr))] gap-2">
          <AnimatePresence initial={false}>
            {list.map((f) => (
              <motion.li
                key={f.id}
                layout
                initial={{ opacity: 0, scale: 0.85 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.85 }}
                transition={{ type: "spring", stiffness: 420, damping: 30 }}
              >
                {isImage(f) ? (
                  <motion.button
                    type="button"
                    whileHover={{ y: -2 }}
                    whileTap={{ scale: 0.96 }}
                    onClick={() => setOpen(photos.findIndex((p) => p.id === f.id))}
                    className="block aspect-square w-full overflow-hidden rounded-lg border bg-muted"
                    aria-label={`View ${f.name}`}
                  >
                    {/* biome-ignore lint/performance/noImgElement: private, access-checked file; next/image would proxy it */}
                    <img src={f.url} alt="" loading="lazy" className="size-full object-cover" />
                  </motion.button>
                ) : (
                  <motion.a
                    href={f.url}
                    whileHover={{ y: -2 }}
                    className="gi-host flex aspect-square w-full flex-col justify-between rounded-lg border bg-card p-2.5"
                    title={f.name}
                  >
                    <GawiIcon name="notes" className="size-5" />
                    <span className="grid gap-0.5">
                      <span className="line-clamp-2 break-all font-medium text-xs">{f.name}</span>
                      <span className="text-[11px] text-muted-foreground">PDF · {fileSize(f.size)}</span>
                    </span>
                  </motion.a>
                )}
              </motion.li>
            ))}
            {pending.map((p) => (
              <motion.li
                key={p.key}
                layout
                initial={{ opacity: 0, scale: 0.85 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0 }}
                className="flex aspect-square flex-col items-center justify-center gap-2 rounded-lg border border-dashed p-2"
                aria-label={`Uploading ${p.name}`}
              >
                <FillGrid progress={p.progress} />
                <span className="w-full truncate text-center text-[11px] text-muted-foreground">{p.name}</span>
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}

      <Viewer
        photos={photos}
        index={open}
        onIndex={setOpen}
        canEdit={canEdit}
        onRemove={(f) => {
          remove.mutate(f.id);
          setOpen(photos.length > 1 ? Math.max(0, (open ?? 0) - 1) : null);
        }}
      />
    </section>
  );
}

function Viewer({
  photos,
  index,
  onIndex,
  canEdit,
  onRemove,
}: {
  photos: StoredFile[];
  index: number | null;
  onIndex: (i: number | null) => void;
  canEdit: boolean;
  onRemove: (f: StoredFile) => void;
}) {
  const f = index === null ? undefined : photos[index];
  const [dir, setDir] = useState(0);
  const go = useCallback(
    (step: number) => {
      if (index === null || photos.length < 2) return;
      setDir(step);
      onIndex((index + step + photos.length) % photos.length);
    },
    [index, photos.length, onIndex],
  );
  useEffect(() => {
    if (index === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") go(1);
      if (e.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, go]);
  return (
    <Dialog open={Boolean(f)} onOpenChange={(o) => !o && onIndex(null)}>
      <DialogContent className="grid max-w-[min(960px,calc(100vw-2rem))] gap-3 p-3 sm:max-w-[min(960px,calc(100vw-2rem))]">
        <DialogTitle className="sr-only">{f?.name ?? "Photo"}</DialogTitle>
        <DialogDescription className="sr-only">Use the arrow keys to see the other photos.</DialogDescription>
        <div className="relative grid h-[min(70svh,720px)] place-items-center overflow-hidden rounded-lg bg-muted">
          <AnimatePresence mode="popLayout" initial={false} custom={dir}>
            {f && (
              // biome-ignore lint/performance/noImgElement: private, access-checked file
              <motion.img
                key={f.id}
                src={f.url}
                alt={f.name}
                initial={{ opacity: 0, x: dir * 40 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: dir * -40 }}
                transition={{ duration: 0.22, ease: [0.2, 0.8, 0.2, 1] }}
                className="max-h-full max-w-full object-contain"
              />
            )}
          </AnimatePresence>
        </div>
        <div className="flex flex-wrap items-center gap-2 px-1">
          <span className="min-w-0 flex-1 truncate text-sm">
            {f?.name} <span className="text-muted-foreground">· {f ? fileSize(f.size) : ""}</span>
            {photos.length > 1 && index !== null && (
              <span className="text-muted-foreground">
                {" "}
                · {index + 1} of {photos.length}
              </span>
            )}
          </span>
          {photos.length > 1 && (
            <>
              <Button variant="outline" size="sm" onClick={() => go(-1)} aria-label="Previous photo">
                Previous
              </Button>
              <Button variant="outline" size="sm" onClick={() => go(1)} aria-label="Next photo">
                Next
              </Button>
            </>
          )}
          {f && (
            <Button variant="outline" size="sm" asChild>
              <a href={f.url} download={f.name}>
                Download
              </a>
            </Button>
          )}
          {canEdit && f && (
            <Button variant="ghost" size="sm" className="text-destructive" onClick={() => onRemove(f)}>
              Remove
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
