"use client";
import { useInfiniteQuery, useIsFetching, useIsMutating, useMutation, useMutationState, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { ifMatch, newIdempotencyKey } from "@/lib/api/client";
import { personalApi, unwrapPersonal, type PersonalSchemas } from "./api";
import { historyQuery, type HistoryFilter } from "./history";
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

export type Operation = PersonalSchemas["TransactionView"];
export type BalanceOverview = PersonalSchemas["BalanceOverview"];
export type PersonalOverview = PersonalSchemas["PersonalOverview"];
export type PersonalAnalytics = PersonalSchemas["PersonalAnalytics"];
export interface Period { from: string; to: string }

/** Every key of a space starts with ["personal", spaceId]: one invalidation refreshes all its figures. */
/**
 * Every Personnel write is sent at once, online or not (P3.6). TanStack's default would hold it while the device says
 * it is offline and send it later on its own: an offline queue, which P1 does not offer and the screens must not
 * pretend to. Sent now, it fails now ("Rien n'a été enregistré"), and the person retries with the same idempotency key.
 */
export const SEND_NOW = { networkMode: "always" } as const;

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
  transfer: (space: string, id: string) => ["personal", space, "figures", "transfer", id] as const,
  history: (space: string, filter: HistoryFilter) => ["personal", space, "figures", "history", filter] as const,
  operation: (space: string, id: string) => ["personal", space, "figures", "operation", id] as const,
  categories: (space: string) => ["personal", space, "categories"] as const,
};

export type AccountBalance = PersonalSchemas["AccountBalance"];
export type CurrencyTotal = PersonalSchemas["CurrencyTotal"];
export type Declaration = PersonalSchemas["BalanceDeclarationView"];
export type Transfer = PersonalSchemas["TransferView"];
export type Category = PersonalSchemas["CategoryView"];
export type OperationDetail = PersonalSchemas["TransactionDetail"];
export type Change = PersonalSchemas["ChangeView"];

export const DECLARE_KEY = ["personal", "declare"] as const;

export function useBalances() {
  const space = useOpenSpace();
  return useQuery({
    queryKey: personalKeys.balances(space.id),
    queryFn: ({ signal }) => unwrapPersonal(personalApi.GET("/api/v1/organizations/{orgId}/balances", { params: { path: { orgId: space.id } }, signal })),
  });
}

export function usePersonalOverview(period: Period) {
  const space = useOpenSpace();
  return useQuery({
    queryKey: personalKeys.overview(space.id, period),
    queryFn: ({ signal }) => unwrapPersonal(personalApi.GET("/api/v1/organizations/{orgId}/personal-overview", {
      params: { path: { orgId: space.id }, query: { from: period.from, to: period.to } }, signal,
    })),
  });
}

export function usePersonalAnalytics(period: Period) {
  const space = useOpenSpace();
  return useQuery({
    queryKey: personalKeys.analytics(space.id, period),
    queryFn: ({ signal }) => unwrapPersonal(personalApi.GET("/api/v1/organizations/{orgId}/personal-analytics", {
      params: { path: { orgId: space.id }, query: { from: period.from, to: period.to } }, signal,
    })),
  });
}

/** Latest operations of the space, or of one account; every row, excluded and cancelled ones included (shown as such). */
export function useOperations(filter: { accountId?: string; size: number }) {
  const space = useOpenSpace();
  return useQuery({
    queryKey: personalKeys.operations(space.id, filter),
    queryFn: ({ signal }) => unwrapPersonal(personalApi.GET("/api/v1/organizations/{orgId}/transactions", {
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
    queryFn: ({ signal }) => unwrapPersonal(personalApi.GET("/api/v1/organizations/{orgId}/transfers", { params: { path: { orgId: space.id }, query: { limit: 200 } }, signal })),
    select: (list) => new Map(list.filter((t) => t.id).map((t) => [t.id!, t])),
  });
}

/** What a screen knows about the transfer behind one leg. */
export type TransferDetail =
  | { status: "ready"; transfer: Transfer }
  | { status: "loading" }
  | { status: "failed" };

export interface TransferLookup {
  /** The transfers known so far, for collapsing legs. Possibly partial: read [detail] before saying anything about one. */
  known: Map<string, Transfer>;
  /** Ready, still loading, or failed: never « nothing » presented as complete. */
  detail: (transferId: string) => TransferDetail;
  /** Some transfer on screen is still being fetched. */
  loading: boolean;
  /** Transfers on screen whose details could not be loaded (after the query client's own retries). */
  failedIds: string[];
  /** The first error behind [failedIds], for its trace reference. */
  error: unknown;
  /** Fetches again only what failed: the latest-200 list if it failed, otherwise each failed transfer. */
  retry: () => void;
}

/**
 * The transfers behind the given rows. The list endpoint returns the latest 200 transfers; a leg whose transfer is
 * older is looked up by id (only for rows on screen). Each transfer on screen is in exactly one state — ready, loading
 * or failed — so a screen can say « détails indisponibles » with a retry instead of showing a partial row as complete.
 */
export function useTransfersFor(rows: readonly Operation[] | undefined): TransferLookup {
  const space = useOpenSpace();
  const recent = useTransfers();
  const needed = [...new Set((rows ?? []).map((r) => r.transferId).filter((id): id is string => Boolean(id)))];
  const listed = recent.data;
  const missing = listed ? needed.filter((id) => !listed.has(id)) : [];
  const older = useQueries({
    queries: missing.map((id) => ({
      queryKey: personalKeys.transfer(space.id, id),
      queryFn: ({ signal }: { signal: AbortSignal }) => unwrapPersonal(personalApi.GET("/api/v1/organizations/{orgId}/transfers/{id}", { params: { path: { orgId: space.id, id } }, signal })),
      staleTime: 60_000,
    })),
  });
  const byId = new Map(missing.map((id, i) => [id, older[i]!] as const));
  const known = new Map(listed ?? []);
  for (const q of older) if (q.data?.id) known.set(q.data.id, q.data);

  const detail = (id: string): TransferDetail => {
    const transfer = known.get(id);
    if (transfer) return { status: "ready", transfer };
    // The list itself failed: nothing on screen can be resolved until it is fetched again.
    if (recent.isError) return recent.isFetching ? { status: "loading" } : { status: "failed" };
    const q = byId.get(id);
    if (q?.isError) return q.isFetching ? { status: "loading" } : { status: "failed" };
    return { status: "loading" };
  };
  const states = needed.map((id) => [id, detail(id).status] as const);
  const failedIds = states.filter(([, s]) => s === "failed").map(([id]) => id);
  const error = failedIds.length === 0 ? null : recent.isError ? recent.error : failedIds.map((id) => byId.get(id)?.error).find(Boolean) ?? null;

  return {
    known,
    detail,
    loading: states.some(([, s]) => s === "loading"),
    failedIds,
    error,
    retry: () => {
      if (recent.isError) { void recent.refetch(); return; }
      for (const id of failedIds) void byId.get(id)?.refetch();
    },
  };
}

/** Rows per page of the history; the backend accepts up to 200. */
export const HISTORY_PAGE = 50;

/**
 * Historique (P3.4): pages of `GET /transactions` with the person's filter, applied by the backend. Pages are only
 * concatenated (never re-sorted or filtered here); a row that moved between two page reads is shown once.
 */
export function useHistory(filter: HistoryFilter) {
  const space = useOpenSpace();
  return useInfiniteQuery({
    queryKey: personalKeys.history(space.id, filter),
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) => unwrapPersonal(personalApi.GET("/api/v1/organizations/{orgId}/transactions", {
      params: { path: { orgId: space.id }, query: { ...historyQuery(filter), page: pageParam, size: HISTORY_PAGE } }, signal,
    })),
    getNextPageParam: (last) => {
      const page = last.page ?? 0;
      return page + 1 < (last.totalPages ?? 0) ? page + 1 : undefined;
    },
    select: (data) => {
      const seen = new Set<string>();
      const items = data.pages.flatMap((p) => p.items ?? []).filter((op) => (op.id && !seen.has(op.id) ? (seen.add(op.id), true) : false));
      return { items, totalItems: data.pages[0]?.totalItems ?? 0 };
    },
  });
}

/** One operation with its change history (`GET /transactions/{id}`); its version is what If-Match sends. */
export function useOperationDetail(id: string) {
  const space = useOpenSpace();
  return useQuery({
    queryKey: personalKeys.operation(space.id, id),
    queryFn: ({ signal }) => unwrapPersonal(personalApi.GET("/api/v1/organizations/{orgId}/transactions/{id}", { params: { path: { orgId: space.id, id } }, signal })),
  });
}

/** Categories of the space that can still be chosen (archived ones are left out). */
export function useCategories() {
  const space = useOpenSpace();
  return useQuery({
    queryKey: personalKeys.categories(space.id),
    queryFn: ({ signal }) => unwrapPersonal(personalApi.GET("/api/v1/organizations/{orgId}/categories", { params: { path: { orgId: space.id } }, signal })),
    select: (list) => list.filter((c) => !c.archived),
    staleTime: 5 * 60_000,
  });
}

export function useDeclarations(accountId: string) {
  const space = useOpenSpace();
  return useQuery({
    queryKey: personalKeys.declarations(space.id, accountId),
    queryFn: ({ signal }) => unwrapPersonal(personalApi.GET("/api/v1/organizations/{orgId}/balance-declarations", {
      params: { path: { orgId: space.id }, query: { accountId } }, signal,
    })),
  });
}

/** The space's accounts (ids, sources, archived flag); figures come from [useBalances]. */
export function useAccounts() {
  const space = useOpenSpace();
  return useQuery({
    queryKey: personalKeys.accounts(space.id),
    queryFn: ({ signal }) => unwrapPersonal(personalApi.GET("/api/v1/organizations/{orgId}/accounts", { params: { path: { orgId: space.id } }, signal })),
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
    ...SEND_NOW,
    mutationKey: DECLARE_KEY,
    mutationFn: (input: DeclareInput) => unwrapPersonal(personalApi.POST("/api/v1/organizations/{orgId}/transactions/declared", {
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
    ...SEND_NOW,
    mutationKey: ["personal", "cancel"],
    mutationFn: ({ id, version, reason }: { id: string; version: number; reason: string }) =>
      unwrapPersonal(personalApi.POST("/api/v1/organizations/{orgId}/transactions/{id}/cancellation", {
        params: { path: { orgId: space.id, id }, header: ifMatch(version) as { "If-Match": string } },
        body: { reason },
      })),
    onSettled: confirm,
  });
}

export interface TransferInput {
  fromAccountId: string;
  toAccountId: string;
  /** What left, positive minor units of the source currency. */
  amountMinor: number;
  /** What arrived, in the destination currency; required between currencies (no rate is ever invented). */
  receivedAmountMinor?: number | null;
  bookingDate: string;
  description?: string | null;
  idempotencyKey: string;
}

export function useCreateTransfer() {
  const space = useOpenSpace();
  const confirm = useConfirmFigures();
  return useMutation({
    ...SEND_NOW,
    mutationKey: ["personal", "transfer"],
    mutationFn: (input: TransferInput) => unwrapPersonal(personalApi.POST("/api/v1/organizations/{orgId}/transfers", {
      params: { path: { orgId: space.id }, header: { "Idempotency-Key": input.idempotencyKey } },
      body: {
        fromAccountId: input.fromAccountId, toAccountId: input.toAccountId, amountMinor: input.amountMinor,
        receivedAmountMinor: input.receivedAmountMinor ?? null, bookingDate: input.bookingDate, description: input.description ?? null,
      },
    })),
    onSettled: confirm,
  });
}

/** D1: cancels the transfer and both declared legs atomically, on the backend; the fee goes with it. */
export const TRANSFER_UNDO_REASON = "Annulé juste après la saisie";

export function useCancelTransfer() {
  const space = useOpenSpace();
  const confirm = useConfirmFigures();
  return useMutation({
    ...SEND_NOW,
    mutationKey: ["personal", "cancel-transfer"],
    mutationFn: ({ id, reason }: { id: string; reason: string }) => unwrapPersonal(personalApi.POST("/api/v1/organizations/{orgId}/transfers/{id}/cancellation", {
      params: { path: { orgId: space.id, id } }, body: { reason },
    })),
    onSettled: confirm,
  });
}

// ------------------------------------------------------------------ P3.4: change an operation after the fact

/**
 * Each change below is checked and recorded by the backend (rules in DeclaredTransactionService, unchanged): the
 * version read with the operation goes in If-Match, so a change made elsewhere in between is refused (409), never
 * overwritten. Nothing here decides what is allowed; the screen only hides actions the backend would refuse.
 */
const ifMatchHeader = (version: number) => ifMatch(version) as { "If-Match": string };

/** Fields of a declared operation that changed; absent fields stay as they are. */
export interface DeclaredEdit { bookingDate?: string; amountMinor?: number; description?: string }

export function useEditDeclared() {
  const space = useOpenSpace();
  const confirm = useConfirmFigures();
  return useMutation({
    ...SEND_NOW,
    mutationKey: ["personal", "edit-declared"],
    mutationFn: ({ id, version, changes, reason }: { id: string; version: number; changes: DeclaredEdit; reason: string | null }) =>
      unwrapPersonal(personalApi.PATCH("/api/v1/organizations/{orgId}/transactions/{id}/declared", {
        params: { path: { orgId: space.id, id }, header: ifMatchHeader(version) },
        body: { ...changes, reason },
      })),
    onSettled: confirm,
  });
}

export function useExcludeOperation() {
  const space = useOpenSpace();
  const confirm = useConfirmFigures();
  return useMutation({
    ...SEND_NOW,
    mutationKey: ["personal", "exclude"],
    mutationFn: ({ id, version, reason }: { id: string; version: number; reason: string }) =>
      unwrapPersonal(personalApi.PUT("/api/v1/organizations/{orgId}/transactions/{id}/exclusion", {
        params: { path: { orgId: space.id, id }, header: ifMatchHeader(version) },
        body: { reason },
      })),
    onSettled: confirm,
  });
}

/** « Réintégrer »: counts an excluded operation again. Refused by the backend when the same money would count twice. */
export function useIncludeOperation() {
  const space = useOpenSpace();
  const confirm = useConfirmFigures();
  return useMutation({
    ...SEND_NOW,
    mutationKey: ["personal", "include"],
    mutationFn: ({ id, version, reason }: { id: string; version: number; reason: string | null }) =>
      unwrapPersonal(personalApi.DELETE("/api/v1/organizations/{orgId}/transactions/{id}/exclusion", {
        params: { path: { orgId: space.id, id }, header: ifMatchHeader(version) },
        body: { reason },
      })),
    onSettled: confirm,
  });
}

export interface CorrectionInput { bookingDate: string; amountMinor: number; description: string; reason: string }

/** An imported line never changes: the backend excludes it and records a declared correction pointing to it. */
export function useCorrectImported() {
  const space = useOpenSpace();
  const confirm = useConfirmFigures();
  return useMutation({
    ...SEND_NOW,
    mutationKey: ["personal", "correct"],
    mutationFn: ({ id, version, input }: { id: string; version: number; input: CorrectionInput }) =>
      unwrapPersonal(personalApi.POST("/api/v1/organizations/{orgId}/transactions/{id}/corrections", {
        params: { path: { orgId: space.id, id }, header: ifMatchHeader(version) },
        body: { bookingDate: input.bookingDate, amountMinor: input.amountMinor, description: input.description, reason: input.reason },
      })),
    onSettled: confirm,
  });
}

/** Unlinks a transfer: both operations stay and count again as income and expense (backend rule). */
export function useUnlinkTransfer() {
  const space = useOpenSpace();
  const confirm = useConfirmFigures();
  return useMutation({
    ...SEND_NOW,
    mutationKey: ["personal", "unlink"],
    mutationFn: (id: string) => unwrapPersonal(personalApi.DELETE("/api/v1/organizations/{orgId}/transfers/{id}", { params: { path: { orgId: space.id, id } } })),
    onSettled: confirm,
  });
}

export interface DeclareBalanceInput { accountId: string; balanceMinor: number; asOfDate: string; idempotencyKey: string }

export function useDeclareBalance() {
  const space = useOpenSpace();
  const confirm = useConfirmFigures();
  return useMutation({
    ...SEND_NOW,
    mutationKey: ["personal", "declare-balance"],
    mutationFn: (input: DeclareBalanceInput) => unwrapPersonal(personalApi.POST("/api/v1/organizations/{orgId}/accounts/{accountId}/balance-declarations", {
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
    ...SEND_NOW,
    mutationKey: ["personal", "withdraw-declaration"],
    mutationFn: (id: string) => unwrapPersonal(personalApi.POST("/api/v1/organizations/{orgId}/balance-declarations/{id}/withdrawal", {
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
