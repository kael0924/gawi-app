import Link from "next/link";
import { GawiLockup } from "@/components/brand/gawi-mark";

// Open to everyone, signed in or not (see OPEN_PAGES in proxy.ts).
export default function LegalLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="min-h-svh bg-background">
      <header className="border-b">
        <div className="mx-auto flex h-16 max-w-[1080px] items-center justify-between gap-4 px-5 sm:px-8">
          <Link
            href="/"
            aria-label="Gawi home"
            className="rounded-md focus-visible:outline-2 focus-visible:outline-ring"
          >
            <GawiLockup size={26} />
          </Link>
          <nav className="flex gap-5 text-sm" aria-label="Legal">
            <Link href="/privacy" className="text-muted-foreground hover:text-foreground">
              Privacy
            </Link>
            <Link href="/terms" className="text-muted-foreground hover:text-foreground">
              Terms
            </Link>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-[1080px] px-5 py-12 sm:px-8 sm:py-16">{children}</main>
    </div>
  );
}
