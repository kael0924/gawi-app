import type { Metadata } from "next";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { USDA_PHOTOS } from "@/features/food/usda-photos";

export const metadata: Metadata = { title: "Photo credits" };

export default function PhotoCreditsPage() {
  const rows = Object.entries(USDA_PHOTOS).sort((a, b) => a[1].name.localeCompare(b[1].name));
  return (
    <div className="mx-auto grid w-full max-w-3xl gap-5">
      <div>
        <Link href="/food" className="text-muted-foreground text-sm hover:text-foreground">
          Food
        </Link>
        <h1 className="mt-1 font-semibold text-2xl tracking-tight">Photo credits</h1>
        <p className="mt-1 text-muted-foreground text-sm">
          Sample photos of built-in foods come from Wikimedia Commons and are used under the licences below. Photos of
          packaged products come from{" "}
          <a
            className="underline underline-offset-2"
            href="https://world.openfoodfacts.org"
            target="_blank"
            rel="noopener noreferrer"
          >
            Open Food Facts
          </a>{" "}
          (CC BY-SA), taken by its contributors.
        </p>
      </div>
      <Card className="gap-0 p-0">
        <ul className="divide-y">
          {rows.map(([id, p]) => (
            <li key={id} className="flex items-center gap-3 px-4 py-2.5">
              {/* biome-ignore lint/performance/noImgElement: tiny bundled thumbnails */}
              <img
                src={`/foods/${id}.webp`}
                alt=""
                className="size-10 shrink-0 rounded-lg object-cover"
                loading="lazy"
              />
              <div className="min-w-0 flex-1 text-sm">
                <p className="truncate font-medium">{p.name}</p>
                <p className="truncate text-muted-foreground text-xs">
                  <a className="underline underline-offset-2" href={p.source} target="_blank" rel="noopener noreferrer">
                    {p.author}
                  </a>
                  , {p.license}
                </p>
              </div>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
