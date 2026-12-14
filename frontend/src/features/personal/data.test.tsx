import { QueryClient, QueryClientProvider, onlineManager } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const GET = vi.fn();
const POST = vi.fn();
vi.mock("@/features/personal/api", async (original) => ({ ...(await original<typeof import("@/features/personal/api")>()), personalApi: { GET, POST } }));

const { declareIntent, useBalances, useDeclareOperation, useFiguresSettling, usePendingOperations } = await import("./data");
const { PersonalSpaceProvider } = await import("./space");

const SPACE = { id: "11111111-1111-1111-1111-111111111111", defaultCurrency: "XOF" };
const ok = (data: unknown) => Promise.resolve({ data, response: new Response(null, { status: 200 }) });
const fail = (status: number, body: unknown) => Promise.resolve({ error: body, response: new Response(null, { status }) });
const balances = (minor: number) => ({ nature: "ESTIMATED_FROM_DECLARATIONS_NOT_A_VERIFIED_BALANCE", accounts: [], totals: [{ currency: "XOF", estimatedBalanceMinor: minor }] });

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}><PersonalSpaceProvider space={SPACE}>{children}</PersonalSpaceProvider></QueryClientProvider>
  );
  return renderHook(() => ({
    balances: useBalances(), declare: useDeclareOperation(), pending: usePendingOperations(), settling: useFiguresSettling(),
  }), { wrapper });
}

const intent = declareIntent({ accountId: "a", bookingDate: "2026-12-14", amountMinor: -2_500, currency: "XOF", description: "Taxi moto" });

describe("personal data layer", () => {
  beforeEach(() => { GET.mockReset(); POST.mockReset(); });

  it("previews what was typed without touching any figure, then shows the backend's figures", async () => {
    GET.mockImplementationOnce(() => ok(balances(10_000)));
    let release!: () => void;
    POST.mockImplementationOnce(() => new Promise((r) => { release = () => r({ data: { id: "t1" }, response: new Response(null, { status: 201 }) }); }));
    const { result } = setup();
    await waitFor(() => expect(result.current.balances.data?.totals?.[0]?.estimatedBalanceMinor).toBe(10_000));

    act(() => { result.current.declare.mutate(intent); });
    await waitFor(() => expect(result.current.pending).toHaveLength(1));
    expect(result.current.pending[0]).toMatchObject({ description: "Taxi moto", amountMinor: -2_500 });
    // The figure is NOT recomputed client-side (10 000 − 2 500): it stays the backend's, flagged as updating.
    expect(result.current.balances.data?.totals?.[0]?.estimatedBalanceMinor).toBe(10_000);
    expect(result.current.settling).toBe(true);

    // The backend answers with its own figure, whatever a client would have computed.
    GET.mockImplementationOnce(() => ok(balances(7_400)));
    act(() => release());
    await waitFor(() => expect(result.current.balances.data?.totals?.[0]?.estimatedBalanceMinor).toBe(7_400));
    await waitFor(() => expect(result.current.settling).toBe(false));
    expect(result.current.pending).toHaveLength(0);
    expect(POST.mock.calls[0]![1].params.header["Idempotency-Key"]).toBe(intent.idempotencyKey);
  });

  it("on failure, nothing has to be rolled back and the error is the backend's", async () => {
    GET.mockImplementation(() => ok(balances(10_000)));
    POST.mockImplementationOnce(() => fail(422, { code: "CATEGORY_KIND_MISMATCH", status: 422 }));
    const { result } = setup();
    await waitFor(() => expect(result.current.balances.data).toBeDefined());
    act(() => { result.current.declare.mutate(intent); });
    await waitFor(() => expect(result.current.declare.isError).toBe(true));
    expect((result.current.declare.error as { code?: string }).code).toBe("CATEGORY_KIND_MISMATCH");
    expect(result.current.pending).toHaveLength(0);
    expect(result.current.balances.data?.totals?.[0]?.estimatedBalanceMinor).toBe(10_000);
  });

  it("offline, a write is sent at once and fails at once: never held to be sent later on its own (P3.6)", async () => {
    GET.mockImplementation(() => ok(balances(10_000)));
    POST.mockImplementation(() => Promise.reject(new TypeError("Failed to fetch")));
    const { result } = setup();
    await waitFor(() => expect(result.current.balances.isSuccess).toBe(true));
    onlineManager.setOnline(false);
    try {
      act(() => { result.current.declare.mutate(intent); });
      await waitFor(() => expect(result.current.declare.isError).toBe(true));
      expect(result.current.declare.isPaused).toBe(false);
      expect(POST).toHaveBeenCalledTimes(1);
    } finally {
      onlineManager.setOnline(true);
    }
    // Back online, nothing is replayed behind the person's back.
    await new Promise((r) => setTimeout(r, 20));
    expect(POST).toHaveBeenCalledTimes(1);
  });

  it("keeps one idempotency key per intent, so a retry is recorded once by the backend", () => {
    const again = { ...intent };
    expect(again.idempotencyKey).toBe(intent.idempotencyKey);
    expect(declareIntent({ ...intent }).idempotencyKey).not.toBe(intent.idempotencyKey);
  });
});
