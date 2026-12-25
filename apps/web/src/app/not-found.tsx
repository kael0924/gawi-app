import type { Metadata } from "next";
import Link from "next/link";
import { StatusPanel } from "@/components/common/status-art";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <main className="grid min-h-svh place-items-center p-6">
      <StatusPanel
        kind="not-found"
        title="This page isn't here"
        bordered={false}
        action={
          <Button asChild>
            <Link href="/today">Go to Today</Link>
          </Button>
        }
      >
        The link may be old, or what it pointed to was deleted.
      </StatusPanel>
    </main>
  );
}
