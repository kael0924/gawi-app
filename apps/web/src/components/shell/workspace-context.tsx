"use client";
import { createContext, type ReactNode, useContext, useEffect, useState } from "react";
import type { Workspace } from "@/lib/api";

type Ctx = { workspace: Workspace | null; workspaces: Workspace[]; setWorkspaceId: (id: string) => void };
const WorkspaceContext = createContext<Ctx | null>(null);
const KEY = "gawi.workspace";

export function WorkspaceProvider({ workspaces, children }: { workspaces: Workspace[]; children: ReactNode }) {
  const personal = workspaces.find((w) => w.kind === "personal") ?? workspaces[0];
  const [id, setId] = useState<string | undefined>(personal?.id);
  useEffect(() => {
    const saved = localStorage.getItem(KEY);
    if (saved && workspaces.some((w) => w.id === saved)) setId(saved);
  }, [workspaces]);
  const workspace = workspaces.find((w) => w.id === id) ?? personal;
  const setWorkspaceId = (next: string) => {
    localStorage.setItem(KEY, next);
    setId(next);
  };
  return (
    <WorkspaceContext value={{ workspace: workspace ?? null, workspaces, setWorkspaceId }}>{children}</WorkspaceContext>
  );
}

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error("useWorkspace must be used inside WorkspaceProvider");
  return ctx;
}
