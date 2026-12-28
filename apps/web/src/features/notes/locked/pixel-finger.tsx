// A fingerprint-sensor finger on the same 7 by 7 habit grid as the lock (design: fingerprint-lock.html, ART.finger).
// currentColor, so the caller sets the colour. `pulse` is the waiting state; it stands still for reduced motion.
import { cn } from "@/lib/utils";

const FINGER = ["..XXX..", ".X...X.", "X.XXX.X", "X.X.X.X", "X.X.X.X", "..X.X..", "..X.X.."] as const;

export function PixelFinger({
  size = "sm",
  pulse = false,
  className,
}: {
  /** sm: 14px in links. md: 27px beside a button label or the waiting line. */
  size?: "sm" | "md";
  pulse?: boolean;
  className?: string;
}) {
  const md = size === "md";
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-grid shrink-0 align-middle",
        md ? "grid-cols-[repeat(7,3px)] gap-px" : "grid-cols-[repeat(7,2px)]",
        pulse && "animate-[gi-finger-pulse_1.4s_ease-in-out_infinite] motion-reduce:animate-none",
        className,
      )}
    >
      {[...FINGER.join("")].map((ch, i) => (
        <i
          // biome-ignore lint/suspicious/noArrayIndexKey: a fixed 7 by 7 grid; position is the identity
          key={i}
          className={cn("block", md ? "size-[3px] rounded-[1px]" : "size-[2px]", ch === "X" ? "bg-current" : "")}
        />
      ))}
    </span>
  );
}
