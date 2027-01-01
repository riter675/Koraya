"use client";
import { useQueries } from "@tanstack/react-query";
import { api, unwrap, type Schemas } from "@/lib/api/client";
import { keys } from "@/lib/api/keys";

/**
 * Matches and exceptions reference transactions by id only. Their details are loaded once per id and cached
 * (shared with the transaction detail dialog), so a page of 20 matches costs at most 40 cached reads.
 */
export function useTransactionsById(orgId: string, ids: Array<string | undefined | null>) {
  const unique = [...new Set(ids.filter((x): x is string => Boolean(x)))];
  const results = useQueries({
    queries: unique.map((id) => ({
      queryKey: keys.scoped(orgId, "transactions", "detail", id),
      queryFn: () => unwrap(api.GET("/api/v1/organizations/{orgId}/transactions/{id}", { params: { path: { orgId, id } } })),
      staleTime: 5 * 60_000,
    })),
  });
  const map = new Map<string, Schemas["TransactionView"]>();
  results.forEach((r, i) => { if (r.data?.transaction) map.set(unique[i]!, r.data.transaction); });
  const failed = new Set(unique.filter((_, i) => results[i]?.isError));
  return { map, failed, retry: () => results.forEach((r) => { if (r.isError) void r.refetch(); }) };
}
