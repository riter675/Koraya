"use client";
import { useQuery } from "@tanstack/react-query";
import { api, unwrap } from "@/lib/api/client";
import { keys } from "@/lib/api/keys";

export function useSources(orgId: string, enabled = true) {
  return useQuery({ queryKey: keys.scoped(orgId, "sources"), enabled, queryFn: () => unwrap(api.GET("/api/v1/organizations/{orgId}/sources", { params: { path: { orgId } } })) });
}
export function useAccounts(orgId: string, enabled = true) {
  return useQuery({ queryKey: keys.scoped(orgId, "accounts"), enabled, staleTime: 5 * 60_000, queryFn: () => unwrap(api.GET("/api/v1/organizations/{orgId}/accounts", { params: { path: { orgId } } })) });
}
export function useCategories(orgId: string, enabled = true) {
  return useQuery({ queryKey: keys.scoped(orgId, "categories"), enabled, staleTime: 5 * 60_000, queryFn: () => unwrap(api.GET("/api/v1/organizations/{orgId}/categories", { params: { path: { orgId } } })) });
}
