"use client";
// People and shared workspaces: their photo when they've set one, otherwise initials. Only our own stored files
// are shown (/api/files/...): anything else in the field is ignored, so no outside image URL can be planted.
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase() || "?";

const ours = (src?: string | null) => (src?.startsWith("/api/files/") ? src : undefined);

export function PersonAvatar({
  name,
  image,
  className,
  title,
}: {
  name: string;
  image?: string | null;
  className?: string;
  title?: string;
}) {
  return (
    <Avatar className={cn("size-8", className)} title={title}>
      {ours(image) && <AvatarImage src={ours(image)} alt="" className="object-cover" />}
      <AvatarFallback className="bg-muted font-semibold text-[0.8em] text-fg-2">{initials(name)}</AvatarFallback>
    </Avatar>
  );
}

export function WorkspaceMark({ name, logo, className }: { name: string; logo?: string | null; className?: string }) {
  return (
    <span
      className={cn(
        "grid size-8 shrink-0 place-items-center overflow-hidden rounded-lg bg-primary font-semibold text-primary-foreground text-sm",
        className,
      )}
    >
      {ours(logo) ? (
        // biome-ignore lint/performance/noImgElement: private, access-checked file
        <img src={ours(logo)} alt="" className="size-full object-cover" />
      ) : (
        name[0]?.toUpperCase()
      )}
    </span>
  );
}
