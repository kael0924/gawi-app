import type { AppType } from "@gawi/api/client";
import { hc, type InferRequestType, type InferResponseType } from "hono/client";
import { ApiError } from "./api";

/** Typed API client: paths, inputs and outputs come from the Hono routes. */
export const client = hc<AppType>("/", { init: { credentials: "same-origin" } });

/** Awaits a client call and returns the JSON body, throwing ApiError with the server's message. */
export async function call<T extends Response & { json(): Promise<unknown> }>(
  p: Promise<T>,
): Promise<Awaited<ReturnType<T["json"]>>> {
  const res = await p;
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new ApiError(res.status, body.error ?? "Something went wrong", body);
  }
  if (res.status === 204) return undefined as Awaited<ReturnType<T["json"]>>;
  return (await res.json()) as Awaited<ReturnType<T["json"]>>;
}

// Takes the workspace id only so call sites read naturally; the id itself is passed as a route param.
export const w = (_workspaceId: string) => client.api.w[":workspaceId"];
export type { InferRequestType, InferResponseType };
