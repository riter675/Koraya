"use client";
import { useQuery } from "@tanstack/react-query";
import { api, unwrap } from "@/lib/api/client";

/** Scopes an API key may carry and subscribable webhook events, as published by the backend. */
export function useDeveloperCatalog() {
  return useQuery({
    queryKey: ["developer-catalog"],
    staleTime: Infinity,
    queryFn: () => unwrap(api.GET("/api/v1/developer/catalog")),
  });
}
