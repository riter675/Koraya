"use client";
import { useQuery } from "@tanstack/react-query";
import { api, unwrap } from "@/lib/api/client";
import { keys } from "@/lib/api/keys";

/** Active suppliers for pickers (first 200, the API maximum page size). */
export function useSupplierOptions(orgId: string) {
  return useQuery({
    queryKey: keys.scoped(orgId, "suppliers", "options"),
    staleTime: 5 * 60_000,
    queryFn: () => unwrap(api.GET("/api/v1/organizations/{orgId}/suppliers", { params: { path: { orgId }, query: { page: 0, size: 200 } } })),
  });
}
