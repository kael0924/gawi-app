"use client";
import {
  type DefaultError,
  type QueryKey,
  type UseQueryOptions,
  type UseQueryResult,
  useQuery as useTanstackQuery,
} from "@tanstack/react-query";
import { useHydrated } from "./use-hydrated";

/**
 * TanStack's useQuery, but a component's hydration render always sees the loading state the server rendered.
 *
 * Pages stream in parts. The shell hydrates first and starts loading the account, progress, today and so on; if a
 * response lands before a later part of the page hydrates, that part would render real data over server HTML that
 * shows the loading state, and React throws a hydration error (#418) and rebuilds the page. Use this everywhere.
 */
export function useQuery<
  TQueryFnData = unknown,
  TError = DefaultError,
  TData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
>(options: UseQueryOptions<TQueryFnData, TError, TData, TQueryKey>): UseQueryResult<TData, TError> {
  const query = useTanstackQuery(options);
  const hydrated = useHydrated();
  if (hydrated) return query;
  return {
    ...query,
    data: undefined,
    error: null,
    status: "pending",
    isPending: true,
    isLoading: true,
    isSuccess: false,
    isError: false,
    isLoadingError: false,
    isRefetchError: false,
    isPlaceholderData: false,
  } as UseQueryResult<TData, TError>;
}
