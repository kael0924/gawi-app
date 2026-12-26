"use client";
import { useState } from "react";
import { GawiIcon } from "@/components/brand/gawi-icon";
import { cn } from "@/lib/utils";
import { USDA_PHOTOS } from "./usda-photos";

type Thumbable = { source: string; sourceRef?: string | null; imageUrl?: string | null; name: string };

/** Where a food's photo lives: Open Food Facts for packaged products, a bundled photo for built-in foods. */
export function foodPhoto(f: Thumbable) {
  if (f.imageUrl) return f.imageUrl;
  if (f.source === "usda" && f.sourceRef && USDA_PHOTOS[f.sourceRef]) return `/foods/${f.sourceRef}.webp`;
  return null;
}

/**
 * A square photo of the food so people can see what they are about to log. Foods with no photo (your own
 * foods, products without one) get a quiet tile with the food icon, so rows stay lined up.
 */
export function FoodThumb({
  food,
  className,
  eager = false,
}: {
  food: Thumbable;
  className?: string;
  /** Load now, not when scrolled to: lazy loading inside the scrolling dialog didn't always start. */
  eager?: boolean;
}) {
  const src = foodPhoto(food);
  const [broken, setBroken] = useState(false);
  const [loaded, setLoaded] = useState(false);
  return (
    <span
      className={cn(
        "relative grid size-11 shrink-0 place-items-center overflow-hidden rounded-xl bg-muted text-muted-foreground",
        className,
      )}
    >
      {/* The icon stays until the photo arrives: Open Food Facts can take a few seconds per image. */}
      {!loaded && <GawiIcon name="food" className="size-5" />}
      {src && !broken && (
        // biome-ignore lint/performance/noImgElement: remote Open Food Facts photos; next/image would proxy them.
        <img
          src={src}
          alt=""
          loading={eager ? "eager" : "lazy"}
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={() => setLoaded(true)}
          onError={() => setBroken(true)}
          className={cn(
            "absolute inset-0 size-full object-cover transition-opacity duration-300 motion-reduce:transition-none",
            loaded ? "opacity-100" : "opacity-0",
          )}
        />
      )}
    </span>
  );
}
