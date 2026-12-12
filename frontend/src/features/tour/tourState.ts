/**
 * Product tour progress, per device, in a plain cookie (nothing goes to web storage, see the session E2E test).
 *   absent      → never seen: a small invitation is offered
 *   "later"     → invitation declined: nothing appears until the person asks from the help page
 *   "paused:N"  → closed at step N: the help page offers to resume there
 *   "go:N"      → asked from the help page: the tour opens at step N on the next workspace page
 *   "done"      → finished or skipped
 */
export const TOUR_COOKIE = "koraya-tour";

export type TourState =
  | { kind: "new" } | { kind: "later" } | { kind: "done" }
  | { kind: "paused"; step: number } | { kind: "go"; step: number };

export function readTour(): TourState {
  if (typeof document === "undefined") return { kind: "done" };
  const raw = document.cookie.split("; ").find((c) => c.startsWith(`${TOUR_COOKIE}=`))?.slice(TOUR_COOKIE.length + 1);
  if (!raw) return { kind: "new" };
  if (raw === "later" || raw === "done") return { kind: raw };
  const m = /^(paused|go):(\d{1,2})$/.exec(raw);
  return m ? { kind: m[1] as "paused" | "go", step: Number(m[2]) } : { kind: "new" };
}

export function writeTour(s: TourState) {
  const value = s.kind === "paused" || s.kind === "go" ? `${s.kind}:${s.step}` : s.kind;
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${TOUR_COOKIE}=${value}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
}
