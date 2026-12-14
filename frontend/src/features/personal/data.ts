"use client";
import { useIsFetching, useIsMutating, useMutation, useMutationState, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ifMatch, newIdempotencyKey, unwrap, type Schemas } from "@/lib/api/client";
import { useOpenSpace } from "./space";

/**
 * Personnel data layer (P3 amendment 3). The backend is the only source of financial truth: every figure on screen
 * (balance, total, fee, breakdown) is a value the backend returned. The client never adds, subtracts, converts or
 * re-aggregates amounts.
 *
 * Optimistic preview, the only kind allowed: while a save is in flight, the operation the person typed is shown as
 * « en cours » (from the mutation's own variables), and the figures that depend on it are flagged as updating. They
 * are not recomputed: once the backend confirms, they are refetched and replaced. On failure nothing has to be rolled
 * back, because nothing was written into the cache.
 */

export type Operation = Schemas["TransactionView"];
export type BalanceOverview = Schemas["BalanceOverview"];
export type PersonalOverview = Schemas["PersonalOverview"];
export type PersonalAnalytics = Schemas["PersonalAnalytics"];
export interface Period { from: string; to: string }

/** Every key of a space starts with ["personal", spaceId]: one invalidation refreshes all its figures. */
export const personalKeys = {
  all: (space: string) => ["personal", space] as const,
  figures: (space: string) => ["personal", space, "figures"] as const,
  balances: (space: string) => ["personal", space, "figures", "balances"] as const,
  overview: (space: string, p: Period) => ["personal", space, "figures", "overview", p.from, p.to] as const,
  analytics: (space: string, p: Period) => ["personal", space, "figures", "analytics", p.from, p.to] as const,
  operations: (space: string, filter: Record<string, unknown>) => ["personal", space, "figures", "operations", filter] as const,
  declarations: (space: string, accountId: string) => ["personal", space, "figures", "declarations", accountId] as const,
  transfers: (space: string) => ["personal", space, "figures", "transfers"] as const,
  accounts: (space: string) => ["personal", space, "figures", "accounts"] as const,
};

export type AccountBalance = Schemas["AccountBalance"];
export type CurrencyTotal = Schemas["CurrencyTotal"];
export type Declaration = Schemas["BalanceDeclarationView"];
export type Transfer = Schemas["TransferView"];

export const DECLARE_KEY = ["personal", "declare"] as const;

export function useBalances() {
  const space = useOpenSpace();
  return useQuery({
    queryKey: personalKeys.balances(space.id),
    queryFn: ({ signal }) => unwrap(api.GET("/api/v1/organizations/{orgId}/balances", { params: { path: { orgId: space.id } }, signal })),
  });
}

export function usePersonalOverview(period: Period) {
  const space = useOpenSpace();
  return useQuery({
    queryKey: personalKeys.overview(space.id, period),
    queryFn: ({ signal }) => unwrap(api.GET("/api/v1/organizations/{orgId}/personal-overview", {
      params: { path: { orgId: space.id }, query: { from: period.from, to: period.to } }, signal,
    })),
  });
}

export function usePersonalAnalytics(period: Period) {
  const space = useOpenSpace();
  return useQuery({
    queryKey: personalKeys.analytics(space.id, period),
    queryFn: ({ signal }) => unwrap(api.GET("/api/v1/organizations/{orgId}/personal-analytics", {
      params: { path: { orgId: space.id }, query: { from: period.from, to: period.to } }, signal,
    })),
  });
}

/** Latest operations of the space, or of one account; every row, excluded and cancelled ones included (shown as such). */
export function useOperations(filter: { accountId?: string; size: number }) {
  const space = useOpenSpace();
  return useQuery({
    queryKey: personalKeys.operations(space.id, filter),
    queryFn: ({ signal }) => unwrap(api.GET("/api/v1/organizations/{orgId}/transactions", {
      params: { path: { orgId: space.id }, query: { size: filter.size, ...(filter.accountId ? { accountId: filter.accountId } : {}) } }, signal,
    })),
  });
}

export const useRecentOperations = (size = 20) => useOperations({ size });

/** Transfers, to show both sides of a leg and the backend's fee. */
export function useTransfers() {
  const space = useOpenSpace();
  return useQuery({
    queryKey: personalKeys.transfers(space.id),
    queryFn: ({ signal }) => unwrap(api.GET("/api/v1/organizations/{orgId}/transfers", { params: { path: { orgId: space.id }, query: { limit: 200 } }, signal })),
    select: (list) => new Map(list.filter((t) => t.id).map((t) => [t.id!, t])),
  });
}

export function useDeclarations(accountId: string) {
  const space = useOpenSpace();
  return useQuery({
    queryKey: personalKeys.declarations(space.id, accountId),
    queryFn: ({ signal }) => unwrap(api.GET("/api/v1/organizations/{orgId}/balance-declarations", {
      params: { path: { orgId: space.id }, query: { accountId } }, signal,
    })),
  });
}

/** The space's accounts (ids, sources, archived flag); figures come from [useBalances]. */
export function useAccounts() {
  const space = useOpenSpace();
  return useQuery({
    queryKey: personalKeys.accounts(space.id),
    queryFn: ({ signal }) => unwrap(api.GET("/api/v1/organizations/{orgId}/accounts", { params: { path: { orgId: space.id } }, signal })),
  });
}

// ------------------------------------------------------------------ writes

export interface DeclareInput {
  accountId: string;
  bookingDate: string;
  /** Signed minor units, as the backend stores them; the sign comes from the chosen kind, never from arithmetic. */
  amountMinor: number;
  currency: string;
  description: string;
  categoryId?: string | null;
  /** One key per intent, kept across retries of the same intent so the backend records it once. */
  idempotencyKey: string;
}

export const declareIntent = (input: Omit<DeclareInput, "idempotencyKey">): DeclareInput => ({ ...input, idempotencyKey: newIdempotencyKey() });

/** Refetches every figure of the space once the backend has confirmed a change. */
function useConfirmFigures() {
  const client = useQueryClient();
  const space = useOpenSpace();
  return () => client.invalidateQueries({ queryKey: personalKeys.figures(space.id) });
}

export function useDeclareOperation() {
  const space = useOpenSpace();
  const confirm = useConfirmFigures();
  return useMutation({
    mutationKey: DECLARE_KEY,
    mutationFn: (input: DeclareInput) => unwrap(api.POST("/api/v1/organizations/{orgId}/transactions/declared", {
      params: { path: { orgId: space.id }, header: { "Idempotency-Key": input.idempotencyKey } },
      body: {
        accountId: input.accountId, bookingDate: input.bookingDate, amountMinor: input.amountMinor,
        description: input.description, categoryId: input.categoryId ?? null,
      },
    })),
    onSettled: confirm,
  });
}

/** D1: definitive, traced; the toast « Annuler » right after a save uses the reason below. */
export const UNDO_REASON = "Annulée juste après la saisie";

export function useCancelOperation() {
  const space = useOpenSpace();
  const confirm = useConfirmFigures();
  return useMutation({
    mutationKey: ["personal", "cancel"],
    mutationFn: ({ id, version, reason }: { id: string; version: number; reason: string }) =>
      unwrap(api.POST("/api/v1/organizations/{orgId}/transactions/{id}/cancellation", {
        params: { path: { orgId: space.id, id }, header: ifMatch(version) as { "If-Match": string } },
        body: { reason },
      })),
    onSettled: confirm,
  });
}

export interface DeclareBalanceInput { accountId: string; balanceMinor: number; asOfDate: string; idempotencyKey: string }

export function useDeclareBalance() {
  const space = useOpenSpace();
  const confirm = useConfirmFigures();
  return useMutation({
    mutationKey: ["personal", "declare-balance"],
    mutationFn: (input: DeclareBalanceInput) => unwrap(api.POST("/api/v1/organizations/{orgId}/accounts/{accountId}/balance-declarations", {
      params: { path: { orgId: space.id, accountId: input.accountId }, header: { "Idempotency-Key": input.idempotencyKey } },
      body: { balanceMinor: input.balanceMinor, asOfDate: input.asOfDate },
    })),
    onSettled: confirm,
  });
}

/** Withdrawing is definitive on the backend (no restore): the screen asks before calling it. */
export function useWithdrawDeclaration() {
  const space = useOpenSpace();
  const confirm = useConfirmFigures();
  return useMutation({
    mutationKey: ["personal", "withdraw-declaration"],
    mutationFn: (id: string) => unwrap(api.POST("/api/v1/organizations/{orgId}/balance-declarations/{id}/withdrawal", {
      params: { path: { orgId: space.id, id } },
    })),
    onSettled: confirm,
  });
}

// ------------------------------------------------------------------ preview state

/** Operations being saved, exactly as typed: shown « en cours », never added into any figure. */
export function usePendingOperations(): DeclareInput[] {
  return useMutationState({
    filters: { mutationKey: DECLARE_KEY, status: "pending" },
    select: (m) => m.state.variables as DeclareInput,
  });
}

/** True while a write is in flight or its confirmed figures are being refetched: show « mise à jour », not a guess. */
export function useFiguresSettling(): boolean {
  const space = useOpenSpace();
  const writing = useIsMutating({ mutationKey: ["personal"] }) > 0;
  const refreshing = useIsFetching({ queryKey: personalKeys.figures(space.id) }) > 0;
  return writing || refreshing;
}
