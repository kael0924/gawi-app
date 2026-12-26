"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef } from "react";

function Reader({ onQuery }: { onQuery: (q: string) => void }) {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const q = params.get("q")?.trim().slice(0, 100) ?? "";
  const apply = useRef(onQuery);
  apply.current = onQuery;
  useEffect(() => {
    if (!q) return;
    apply.current(q);
    const rest = new URLSearchParams(params);
    rest.delete("q");
    router.replace(rest.size ? `${pathname}?${rest}` : pathname, { scroll: false });
  }, [q, params, pathname, router]);
  return null;
}

/**
 * Hands a page the `?q=` it was opened with (from "See all" in search), then tidies it out of the URL.
 * Its own Suspense boundary means the page around it doesn't need one for useSearchParams.
 */
export function UrlQuery({ onQuery }: { onQuery: (q: string) => void }) {
  return (
    <Suspense fallback={null}>
      <Reader onQuery={onQuery} />
    </Suspense>
  );
}
