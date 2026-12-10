import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { File } from "expo-file-system";
import { useSession } from "@/auth/session";
import { decimalBodySerializer, decimalToken } from "@/lib/formatting/money";
import { api, authorizedFetch, newIdempotencyKey, unwrap, type Schemas } from "./client";

export type Organization = Schemas["OrganizationView"];
export type Transaction = Schemas["TransactionView"];
export type Expense = Schemas["ExpenseView"];
export type Receipt = Schemas["ReceiptView"];
export type ExpenseStatus = NonNullable<Expense["status"]>;

/** Cache keys are scoped by organization so switching organization never shows another one's data. */
export const keys = {
  me: ["me"] as const,
  orgs: ["organizations"] as const,
  org: (orgId: string) => ["org", orgId] as const,
  scoped: (orgId: string, ...rest: unknown[]) => ["org", orgId, ...rest] as const,
};

export function useMe() {
  return useQuery({ queryKey: keys.me, queryFn: () => unwrap(api.GET("/api/v1/me")) });
}

export function useOrganizations() {
  return useQuery({ queryKey: keys.orgs, queryFn: () => unwrap(api.GET("/api/v1/organizations")) });
}

/** The selected organization and the caller's permissions in it (computed by the backend; it grants nothing). */
export function useCurrentOrg() {
  const { organizationId } = useSession();
  const q = useQuery({
    queryKey: keys.org(organizationId ?? "none"),
    enabled: !!organizationId,
    queryFn: () => unwrap(api.GET("/api/v1/organizations/{id}", { params: { path: { id: organizationId! } } })),
  });
  const permissions = new Set(q.data?.myPermissions ?? []);
  return { orgId: organizationId!, org: q.data, can: (p: string) => permissions.has(p), query: q };
}

/** Month to date, as ISO dates (the backend books calendar dates). */
export function monthToDate(now = new Date()) {
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  return { from: iso(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))), to: iso(now) };
}

export function useFlowSummary(orgId: string, from: string, to: string) {
  return useQuery({
    queryKey: keys.scoped(orgId, "summary", from, to),
    queryFn: () => unwrap(api.GET("/api/v1/organizations/{orgId}/transactions/summary", { params: { path: { orgId }, query: { from, to } } })),
  });
}

export function useTransactions(orgId: string, filter: { q?: string; direction?: "CREDIT" | "DEBIT"; size?: number }) {
  return useQuery({
    queryKey: keys.scoped(orgId, "transactions", filter),
    queryFn: () => unwrap(api.GET("/api/v1/organizations/{orgId}/transactions", {
      params: { path: { orgId }, query: { q: filter.q || undefined, direction: filter.direction, page: 0, size: filter.size ?? 50 } },
    })),
  });
}

export function useTransaction(orgId: string, id: string) {
  return useQuery({
    queryKey: keys.scoped(orgId, "transaction", id),
    queryFn: () => unwrap(api.GET("/api/v1/organizations/{orgId}/transactions/{id}", { params: { path: { orgId, id } } })),
  });
}

export function useExpenses(orgId: string, filter: { status?: ExpenseStatus; mine?: boolean; size?: number }) {
  return useQuery({
    queryKey: keys.scoped(orgId, "expenses", filter),
    queryFn: () => unwrap(api.GET("/api/v1/organizations/{orgId}/expenses", {
      params: { path: { orgId }, query: { status: filter.status, mine: filter.mine, page: 0, size: filter.size ?? 50 } },
    })),
  });
}

export function useExpense(orgId: string, id: string) {
  return useQuery({
    queryKey: keys.scoped(orgId, "expense", id),
    queryFn: () => unwrap(api.GET("/api/v1/organizations/{orgId}/expenses/{id}", { params: { path: { orgId, id } } })),
  });
}

export function useReceipts(orgId: string, expenseId: string) {
  return useQuery({
    queryKey: keys.scoped(orgId, "receipts", expenseId),
    queryFn: () => unwrap(api.GET("/api/v1/organizations/{orgId}/expenses/{expenseId}/receipts", { params: { path: { orgId, expenseId } } })),
  });
}

export function useExpenseCategories(orgId: string) {
  return useQuery({
    queryKey: keys.scoped(orgId, "categories"),
    staleTime: 5 * 60_000,
    queryFn: async () => (await unwrap(api.GET("/api/v1/organizations/{orgId}/categories", { params: { path: { orgId } } })))
      .filter((c) => c.kind === "EXPENSE" || c.kind === "ANY"),
  });
}

/** Invalidates everything about expenses of the organization (lists, details, counts). */
function useExpenseInvalidation(orgId: string) {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ predicate: (q) => q.queryKey[0] === "org" && q.queryKey[1] === orgId && ["expenses", "expense", "receipts"].includes(String(q.queryKey[2])) });
}

export interface NewExpense {
  description: string; amountMinor: bigint; currency: string; expenseDate: string;
  categoryId?: string | null; invoiceReference?: string | null;
}

/** One idempotency key per attempt of the same values: a retry after a lost response cannot create a second expense. */
export function useCreateExpense(orgId: string) {
  const invalidate = useExpenseInvalidation(orgId);
  return useMutation({
    mutationFn: async ({ v, idempotencyKey }: { v: NewExpense; idempotencyKey: string }) => {
      const raw = await unwrap(api.POST("/api/v1/organizations/{orgId}/expenses", {
        params: { path: { orgId }, header: { "Idempotency-Key": idempotencyKey } },
        body: {
          description: v.description, amount: decimalToken(v.amountMinor, v.currency), currency: v.currency, expenseDate: v.expenseDate,
          categoryId: v.categoryId || null, invoiceReference: v.invoiceReference || null, supplierId: null, dueDate: null,
        },
        // The amount goes out as the exact decimal the person typed, never through a binary float.
        bodySerializer: decimalBodySerializer,
      }));
      // The idempotent endpoint replays the stored JSON; accept either form (same as the web client).
      return (typeof raw === "string" ? JSON.parse(raw) : raw) as Expense;
    },
    onSuccess: invalidate,
  });
}

export function useExpenseAction(orgId: string, id: string) {
  const invalidate = useExpenseInvalidation(orgId);
  const path = { orgId, id };
  return {
    submit: useMutation({ mutationFn: () => unwrap(api.POST("/api/v1/organizations/{orgId}/expenses/{id}/submit", { params: { path } })), onSuccess: invalidate }),
    cancel: useMutation({ mutationFn: () => unwrap(api.POST("/api/v1/organizations/{orgId}/expenses/{id}/cancel", { params: { path } })), onSuccess: invalidate }),
    approve: useMutation({
      mutationFn: (v: { acknowledgeBudgetOverrun?: boolean; reason?: string }) =>
        unwrap(api.POST("/api/v1/organizations/{orgId}/expenses/{id}/approve", { params: { path }, body: v })),
      onSuccess: invalidate,
    }),
    reject: useMutation({
      mutationFn: (reason: string) => unwrap(api.POST("/api/v1/organizations/{orgId}/expenses/{id}/reject", { params: { path }, body: { reason } })),
      onSuccess: invalidate,
    }),
  };
}

export interface LocalFile { uri: string; name: string; type: "image/jpeg" | "image/png" | "application/pdf" }

export function useAddReceipt(orgId: string, expenseId: string) {
  const invalidate = useExpenseInvalidation(orgId);
  return useMutation({
    mutationFn: async (file: LocalFile) => {
      const res = await authorizedFetch(`/api/v1/organizations/${orgId}/expenses/${expenseId}/receipts`, () => {
        const form = new FormData();
        // Expo's fetch (SDK 58) takes a Blob-like part: expo-file-system's File (name from its path, bytes read natively).
        // The legacy React Native { uri, name, type } object is rejected ("Unsupported FormDataPart implementation").
        form.append("file", new File(file.uri) as unknown as Blob, file.name);
        return { method: "POST", body: form };
      });
      return (await res.json()) as Receipt;
    },
    onSuccess: invalidate,
  });
}

export function useRemoveReceipt(orgId: string, expenseId: string) {
  const invalidate = useExpenseInvalidation(orgId);
  return useMutation({
    mutationFn: (receiptId: string) => unwrap(api.DELETE("/api/v1/organizations/{orgId}/expenses/{expenseId}/receipts/{receiptId}", {
      params: { path: { orgId, expenseId, receiptId } },
    })),
    onSuccess: invalidate,
  });
}

export { newIdempotencyKey };
