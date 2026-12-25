"use client";
import { usePathname } from "next/navigation";
import { createContext, type ReactNode, Suspense, useContext, useEffect, useState } from "react";

// The shell needs the path for active nav states, but reading it outside <Suspense> stops dynamic routes
// (e.g. /trackers/[id]) from sharing one prerendered shell. One small boundary reads it for everyone.
const PathContext = createContext("");

function Sync({ onChange }: { onChange: (p: string) => void }) {
  const p = usePathname();
  useEffect(() => onChange(p), [p, onChange]);
  return null;
}

export function CurrentPathProvider({ children }: { children: ReactNode }) {
  const [path, setPath] = useState("");
  return (
    <PathContext value={path}>
      <Suspense fallback={null}>
        <Sync onChange={setPath} />
      </Suspense>
      {children}
    </PathContext>
  );
}

export const useCurrentPath = () => useContext(PathContext);
/** Active for the page itself and anything under it (/trackers and /trackers/123). */
export const isActive = (path: string, href: string) => path === href || path.startsWith(`${href}/`);
