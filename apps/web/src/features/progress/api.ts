"use client";
import { useQuery } from "@tanstack/react-query";
import { call, client, type InferResponseType } from "@/lib/client";

const p = client.api.progress.page;
export type ProgressPage = InferResponseType<typeof p.$get, 200>;
export type Badge = ProgressPage["badges"][number];

export const useProgressPage = (year?: number) =>
  useQuery({
    queryKey: ["progress", "page", year ?? "now"],
    queryFn: () => call(p.$get({ query: { year: year ? String(year) : undefined } })),
    placeholderData: (prev) => prev,
    refetchOnMount: "always",
  });
