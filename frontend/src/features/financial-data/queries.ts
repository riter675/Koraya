"use client";
import { useQuery } from "@tanstack/react-query";
import { api, unwrap } from "@/lib/api/client";
import { keys } from "@/lib/api/keys";

// Pickers use the active lists; management screens ask for archived items too. Both share the key prefix, so one
// invalidation of ["org", id, "sources"] refreshes every variant.
export function useSources(orgId: string, enabled = true, includeArchived = false) {
  return useQuery({
    queryKey: keys.scoped(orgId, "sources", { includeArchived }), enabled,
    queryFn: () => unwrap(api.GET("/api/v1/organizations/{orgId}/sources", { params: { path: { orgId }, query: { includeArchived } } })),
  });
}
export function useAccounts(orgId: string, enabled = true, includeArchived = false) {
  return useQuery({
    queryKey: keys.scoped(orgId, "accounts", { includeArchived }), enabled, staleTime: 5 * 60_000,
    queryFn: () => unwrap(api.GET("/api/v1/organizations/{orgId}/accounts", { params: { path: { orgId }, query: { includeArchived } } })),
  });
}
export function useCategories(orgId: string, enabled = true, includeArchived = false) {
  return useQuery({
    queryKey: keys.scoped(orgId, "categories", { includeArchived }), enabled, staleTime: 5 * 60_000,
    queryFn: () => unwrap(api.GET("/api/v1/organizations/{orgId}/categories", { params: { path: { orgId }, query: { includeArchived } } })),
  });
}
