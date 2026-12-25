"use client";
import { useQuery } from "@tanstack/react-query";
import { call, client, type InferResponseType } from "@/lib/client";

const r = client.api.w[":workspaceId"].review;
export type ReviewData = InferResponseType<typeof r.$get, 200>;
export type ReadyReview = Extract<ReviewData, { ready: true }>;
export type CompareData = InferResponseType<typeof r.compare.$get, 200>;

export const useReview = (ws: string | undefined, from: string, to: string) =>
  useQuery({
    queryKey: ["review", ws, from, to],
    queryFn: () => call(r.$get({ param: { workspaceId: ws! }, query: { from, to } })),
    enabled: !!ws,
    placeholderData: (prev) => prev,
  });

export const useCompare = (ws: string | undefined, a: string, b: string, enabled = true) =>
  useQuery({
    queryKey: ["review-compare", ws, a, b],
    queryFn: () => call(r.compare.$get({ param: { workspaceId: ws! }, query: { a, b } })),
    enabled: !!ws && enabled,
    placeholderData: (prev) => prev,
  });
