"use client";
import { useQuery } from "@/lib/query";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    /** The parsed error body, for callers that need more than the message (a 409's current updatedAt). */
    public body: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, { ...init, credentials: "same-origin" });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new ApiError(res.status, body.error ?? "Something went wrong", body);
  }
  return res.json() as Promise<T>;
}

export type Workspace = {
  id: string;
  name: string;
  kind: "personal" | "shared";
  role: string;
  /** The workspace picture (/api/files/:id), set by an admin. */
  logo: string | null;
};
export type Preferences = {
  theme: "light" | "dark" | "system";
  showXp: boolean;
  celebrations: boolean;
  /** When locked notes lock themselves again. */
  notesAutoLock: "1m" | "5m" | "15m" | "blur";
  /** The Diary asks for a fingerprint (or the vault passphrase) each time it opens. */
  diaryLock: boolean;
  /** True while this person has their own Gemini key connected for the Quick log helper. */
  aiAssist: boolean;
  /** Modules left out of the sidebar. */
  hiddenModules: string[];
  /** False only for a brand-new account that hasn't finished or skipped onboarding. */
  onboarded: boolean;
};
export type Me = {
  user: {
    id: string;
    name: string;
    email: string;
    /** Profile photo (/api/files/:id), or null for initials. */
    image: string | null;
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
