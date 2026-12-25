import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { StatusArt } from "@/components/common/status-art";
import { ALL_ITEMS, findItem } from "@/components/shell/nav";
import { Button } from "@/components/ui/button";

// Pages planned for Phase 1b render an honest placeholder until they are built.
const SLUGS = [...ALL_ITEMS.filter((i) => i.phase === "1b" && !i.built).map((i) => i.slug), "settings"];
const label = (slug: string) => (slug === "settings" ? "Settings" : findItem(slug)?.label);

export function generateStaticParams() {
  return SLUGS.map((module) => ({ module }));
}

export async function generateMetadata({ params }: PageProps<"/[module]">): Promise<Metadata> {
  const { module } = await params;
  return { title: label(module) ?? "Not found" };
}

export default async function ModulePage({ params }: PageProps<"/[module]">) {
  const { module } = await params;
  if (!SLUGS.includes(module)) notFound();
  return (
    <div className="mx-auto grid max-w-5xl gap-6">
      <h1 className="font-semibold text-2xl tracking-tight">{label(module)}</h1>
      <div className="grid place-items-center gap-3 rounded-lg border border-dashed px-6 py-16 text-center">
        <StatusArt kind="empty" className="mb-1 w-24" />
        <p className="font-medium">Not built yet</p>
        <p className="max-w-sm text-muted-foreground text-sm">
          {label(module)} is planned for the next phase. Its design is ready in the design proposal.
        </p>
        <Button variant="outline" size="sm" asChild>
          <Link href="/today">Back to Today</Link>
        </Button>
      </div>
    </div>
  );
}
