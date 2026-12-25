"use client";
import { useQuery } from "@tanstack/react-query";
import { call, client, type InferResponseType } from "@/lib/client";

const t = client.api.w[":workspaceId"].today;
export type TodayData = InferResponseType<typeof t.$get, 200>;
export type TodayCard = TodayData["cards"][number];

// Refreshed after every save in the app (see Providers), and on each visit.
export const useTodayScreen = (ws: string | undefined) =>
  useQuery({
    queryKey: ["today", ws],
    queryFn: () => call(t.$get({ param: { workspaceId: ws! } })),
    enabled: !!ws,
    refetchOnMount: "always",
    placeholderData: (prev) => prev,
  });
