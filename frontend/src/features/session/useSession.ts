"use client";
import { useQuery } from "@tanstack/react-query";
import { keys } from "@/lib/api/keys";
import type { Schemas } from "@/lib/api/client";

export interface SessionState {
  authenticated: boolean;
  mfaPending?: boolean;
  unavailable?: boolean;
  user?: Schemas["UserProfile"] | null;
}

export async function fetchSession(): Promise<SessionState> {
  const r = await fetch("/bff/auth/session", { credentials: "same-origin", cache: "no-store" });
  if (!r.ok) return { authenticated: false, unavailable: true };
  return (await r.json()) as SessionState;
}

export function useSession() {
  return useQuery({ queryKey: keys.session(), queryFn: fetchSession, staleTime: 60_000 });
}
