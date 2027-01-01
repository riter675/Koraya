"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, unwrap, type Schemas } from "@/lib/api/client";
import { keys } from "@/lib/api/keys";

/**
 * Guidance (ADR-0026): first steps, month review, reminders, usefulness answers and the usage-measurement choice.
 * Nothing here carries an amount. A failed read hides the optional block that needed it, never the screen around it.
 */
export type NotificationKind = NonNullable<Schemas["NotificationView"]["kind"]>;
export type Preference = Schemas["NotificationPreference"];
export type Insight = NonNullable<Schemas["InsightFeedbackView"]["insight"]>;

const org = (orgId: string) => ({ params: { path: { orgId } } });

export function useSpaceFeatures(orgId: string) {
  return useQuery({ queryKey: keys.scoped(orgId, "features"), staleTime: 300_000, queryFn: () => unwrap(api.GET("/api/v1/organizations/{orgId}/features", org(orgId))) });
}

export function useFirstSteps(orgId: string) {
  return useQuery({ queryKey: keys.scoped(orgId, "first-steps"), queryFn: () => unwrap(api.GET("/api/v1/organizations/{orgId}/first-steps", org(orgId))) });
}

export function useDismissFirstSteps(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => unwrap(api.POST("/api/v1/organizations/{orgId}/first-steps/dismiss", org(orgId))),
    onSuccess: (view) => qc.setQueryData(keys.scoped(orgId, "first-steps"), view),
  });
}

export function useMonthReview(orgId: string, month?: string) {
  return useQuery({
    queryKey: keys.scoped(orgId, "month-review", month ?? "last"),
    queryFn: () => unwrap(api.GET("/api/v1/organizations/{orgId}/month-review", { params: { path: { orgId }, query: month ? { month } : {} } })),
  });
}

export function useReviewMonth(orgId: string, month: string) {
  const qc = useQueryClient();
  const done = () => qc.invalidateQueries({ queryKey: keys.scoped(orgId, "month-review") });
  const path = { orgId, month };
  return {
    complete: useMutation({
      mutationFn: (acknowledgeOpenItems: boolean) => unwrap(api.PUT("/api/v1/organizations/{orgId}/month-review/{month}", { params: { path }, body: { acknowledgeOpenItems } })),
      onSettled: done,
    }),
    reopen: useMutation({ mutationFn: () => unwrap(api.DELETE("/api/v1/organizations/{orgId}/month-review/{month}", { params: { path } })), onSettled: done }),
  };
}

export function useInsightFeedback(orgId: string, insight: Insight, period: string) {
  const qc = useQueryClient();
  const key = keys.scoped(orgId, "insight-feedback", insight, period);
  const answer = useQuery({ queryKey: key, queryFn: () => unwrap(api.GET("/api/v1/organizations/{orgId}/insight-feedback", { params: { path: { orgId }, query: { insight, period } } })) });
  const rate = useMutation({
    mutationFn: (useful: boolean) => unwrap(api.PUT("/api/v1/organizations/{orgId}/insight-feedback", { params: { path: { orgId } }, body: { insight, period, useful } })),
    onSuccess: (view) => qc.setQueryData(key, view),
  });
  return { answer, rate };
}

export function useNotifications() {
  return useQuery({ queryKey: keys.me("notifications"), queryFn: () => unwrap(api.GET("/api/v1/me/notifications")) });
}

export function useMarkRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => unwrap(api.POST("/api/v1/me/notifications/{id}/read", { params: { path: { id } } })),
    onSuccess: (list) => qc.setQueryData(keys.me("notifications"), list),
  });
}

export function usePreferences() {
  const qc = useQueryClient();
  const key = keys.me("notification-preferences");
  const list = useQuery({ queryKey: key, queryFn: () => unwrap(api.GET("/api/v1/me/notification-preferences")) });
  const choose = useMutation({
    mutationFn: ({ kind, inApp, email }: { kind: NotificationKind; inApp: boolean; email: boolean }) =>
      unwrap(api.PUT("/api/v1/me/notification-preferences/{kind}", { params: { path: { kind } }, body: { inApp, email } })),
    // The switch answers at once; choices made in a row are sent one after the other, and a refused one goes back to what the server holds.
    mutationKey: key,
    scope: { id: "notification-preferences" },
    onMutate: async (next) => {
      await qc.cancelQueries({ queryKey: key });
      qc.setQueryData<typeof list.data>(key, (old) => old?.map((p) => (p.kind === next.kind ? { ...p, ...next } : p)));
    },
    onSuccess: (view) => { if (qc.isMutating({ mutationKey: key }) === 1) qc.setQueryData(key, view); },
    onError: () => qc.invalidateQueries({ queryKey: key }),
  });
  return { list, choose };
}

export function useUsageMeasurement() {
  const qc = useQueryClient();
  const key = keys.me("usage-measurement");
  const state = useQuery({ queryKey: key, queryFn: () => unwrap(api.GET("/api/v1/me/usage-measurement")) });
  const choose = useMutation({
    mutationFn: (granted: boolean) => unwrap(api.PUT("/api/v1/me/usage-measurement", { body: { granted } })),
    onSuccess: (view) => qc.setQueryData(key, view),
  });
  return { state, choose };
}
