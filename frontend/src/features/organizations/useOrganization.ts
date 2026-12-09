"use client";
import { useQuery } from "@tanstack/react-query";
import { useParams } from "next/navigation";
import { useMemo } from "react";
import { api, unwrap } from "@/lib/api/client";
import { keys } from "@/lib/api/keys";
import { PermissionSet } from "@/lib/permissions";

export function useOrgId(): string {
  const params = useParams<{ orgId: string }>();
  if (!params?.orgId) throw new Error("useOrgId outside /app/[orgId]");
  return params.orgId;
}

export function useOrganizations() {
  return useQuery({ queryKey: keys.orgs(), queryFn: () => unwrap(api.GET("/api/v1/organizations")) });
}

/** The current organization and the caller's permissions in it (computed by the backend). */
export function useOrganization() {
  const orgId = useOrgId();
  const q = useQuery({
    queryKey: keys.org(orgId),
    queryFn: () => unwrap(api.GET("/api/v1/organizations/{id}", { params: { path: { id: orgId } } })),
  });
  const permissions = useMemo(() => new PermissionSet(q.data?.myPermissions), [q.data?.myPermissions]);
  return { ...q, orgId, org: q.data, permissions, currency: q.data?.defaultCurrency ?? "XOF" };
}
