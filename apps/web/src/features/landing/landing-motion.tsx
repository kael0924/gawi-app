"use client";

import { useEffect } from "react";
import { initLanding } from "./motion";

// Starts the landing page's scroll and click behaviour once the server markup is on screen.
export function LandingMotion({ rootId }: { rootId: string }) {
  useEffect(() => {
    const root = document.getElementById(rootId);
    return root ? initLanding(root) : undefined;
  }, [rootId]);
  return null;
}
