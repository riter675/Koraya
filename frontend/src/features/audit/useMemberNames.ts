"use client";
import { useQuery } from "@tanstack/react-query";
import { useOrganization } from "@/features/organizations/useOrganization";
import { api, unwrap } from "@/lib/api/client";
import { keys } from "@/lib/api/keys";

/** Member display names by user id, for audit timelines. Empty when the viewer cannot read members. */
export function useMemberNames(orgId: string) {
  const { permissions } = useOrganization();
  const members = useQuery({
    queryKey: keys.scoped(orgId, "members"),
    enabled: permissions.has("MEMBER_READ"),
    queryFn: () => unwrap(api.GET("/api/v1/organizations/{id}/members", { params: { path: { id: orgId } } })),
  });
  const names = new Map((members.data ?? []).map((m) => [m.userId!, `${m.firstName ?? ""} ${m.lastName ?? ""}`.trim() || m.email!]));
  return { members, names };
}
