import "server-only";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { backendFetch, backendHeaders, forwardContext } from "./backend";
import { SESSION_COOKIE, readSession } from "./session";

/** What the personal layout needs before rendering: the space of the signed-in person, or none yet (onboarding). */
export interface PersonalSpaceRef {
  id: string;
  defaultCurrency: string;
}

export interface PersonalAccess {
  space: PersonalSpaceRef | null;
  /**
   * The arrival flow (P3.1) is shown while there is no space, or a space without any active account: an arrival
   * interrupted after the space was opened resumes at the account choice instead of leaving an empty space.
   */
  arriving: boolean;
}

/**
 * Server-side gate of KORAYA Personnel (decision D3). The backend decides: when its flag is off, this route does not
 * exist (404), whatever the browser says. The flag never grants anything: every later call is still authorized by the
 * backend (membership, permission, space kind). The space id is resolved here, never taken from the URL (D5).
 */
export async function requirePersonalAccess(): Promise<PersonalAccess> {
  const session = readSession((await cookies()).get(SESSION_COOKIE())?.value);
  if (!session) redirect("/login?next=/app/personnel");
  const ctx = forwardContext(await headers());
  const get = (path: string) => backendFetch(path, { headers: backendHeaders(ctx, session.accessToken), timeoutMs: 10_000 });

  const me = await get("/api/v1/me");
  if (me.status === 401) redirect("/login?next=/app/personnel&reason=expired");
  if (!me.ok) throw new Error(`Profile unavailable (${me.status})`);
  const profile = (await me.json()) as { features?: { personalSpace?: boolean } };
  if (profile.features?.personalSpace !== true) notFound();

  const space = await get("/api/v1/me/personal-space");
  if (space.status === 404) return { space: null, arriving: true };
  if (!space.ok) throw new Error(`Personal space unavailable (${space.status})`);
  const body = (await space.json()) as { id?: string; defaultCurrency?: string };
  if (!body.id || !body.defaultCurrency) throw new Error("Personal space response is incomplete");
  const ref = { id: body.id, defaultCurrency: body.defaultCurrency };

  const accounts = await get(`/api/v1/organizations/${encodeURIComponent(ref.id)}/accounts`);
  if (!accounts.ok) throw new Error(`Accounts unavailable (${accounts.status})`);
  const list = (await accounts.json()) as { archived?: boolean }[];
  return { space: ref, arriving: !list.some((a) => !a.archived) };
}
