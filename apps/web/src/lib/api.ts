"use client";
import { useQuery } from "@tanstack/react-query";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, { ...init, credentials: "same-origin" });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new ApiError(res.status, body.error ?? "Something went wrong");
  }
  return res.json() as Promise<T>;
}

export type Workspace = { id: string; name: string; kind: "personal" | "shared"; role: string };
export type Preferences = { theme: "light" | "dark" | "system"; showXp: boolean; celebrations: boolean };
export type Me = {
  user: {
    id: string;
    name: string;
    email: string;
    role: string;
    timezone: string;
    createdAt: string;
    twoFactorEnabled: boolean;
    emailVerified: boolean;
  };
  preferences: Preferences;
  workspaces: Workspace[];
};

export const useMe = () => useQuery({ queryKey: ["me"], queryFn: () => api<Me>("/me") });
