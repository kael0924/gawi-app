"use client";
import { useEffect, useState } from "react";
import { useProgress } from "./progress";

/**
 * Today's date in the account timezone (from the API), falling back to the browser's date after mount.
 * Returns "" during prerender so no component reads the clock while Next builds the static shell.
 */
export function useToday() {
  const server = useProgress().data?.today;
  const [client, setClient] = useState("");
  useEffect(() => setClient(new Date().toLocaleDateString("en-CA")), []);
  return server ?? client;
}
