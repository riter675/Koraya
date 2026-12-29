"use client";
import { useQuery } from "@tanstack/react-query";
import { useParams } from "next/navigation";
import { useMemo, useSyncExternalStore } from "react";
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

const never = () => () => {};

/** The current organization and the caller's permissions in it (computed by the backend).
 * Pending while a component hydrates: the shell hydrates before the page, so on a slower engine (Safari) the answer could
 * already be there when the page's turn came, and its first render would not match the server's HTML. */
export function useOrganization() {
  const orgId = useOrgId();
  const q = useQuery({
    queryKey: keys.org(orgId),
    queryFn: () => unwrap(api.GET("/api/v1/organizations/{id}", { params: { path: { id: orgId } } })),
  });
  const hydrated = useSyncExternalStore(never, () => true, () => false);
  const org = hydrated ? q.data : undefined;
  const permissions = useMemo(() => new PermissionSet(org?.myPermissions), [org?.myPermissions]);
  return { ...q, isPending: q.isPending || !hydrated, orgId, org, permissions, currency: org?.defaultCurrency ?? "XOF" };
}
