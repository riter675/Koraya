/** Query keys. Everything organization-scoped starts with ['org', orgId] so a switch can drop it in one call. */
export const keys = {
  session: () => ["session"] as const,
  orgs: () => ["orgs"] as const,
  org: (orgId: string) => ["org", orgId] as const,
  scoped: (orgId: string, ...rest: unknown[]) => ["org", orgId, ...rest] as const,
  me: (...rest: unknown[]) => ["me", ...rest] as const,
};
