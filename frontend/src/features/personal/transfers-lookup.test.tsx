import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, renderHook, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const GET = vi.fn();
vi.mock("@/features/personal/api", async (original) => ({ ...(await original<typeof import("@/features/personal/api")>()), personalApi: { GET } }));
const { useTransfersFor } = await import("./data");
const { PersonalSpaceProvider } = await import("./space");
const { OperationRow } = await import("./parts/OperationRow");
const { TransferDetailsNotice } = await import("./parts/TransferDetailsNotice");

const LIST = "/api/v1/organizations/{orgId}/transfers";
const ONE = "/api/v1/organizations/{orgId}/transfers/{id}";
const ok = (data: unknown) => Promise.resolve({ data, response: new Response(null, { status: 200 }) });
const fail = (status = 503) => Promise.resolve({ error: { status, code: "SERVICE_UNAVAILABLE", traceId: "trace-1" }, response: new Response(null, { status }) });
const never = () => new Promise(() => {});
const transfer = (id: string, feeMinor = 500) => ({
  id, feeMinor, outgoing: { id: `${id}-out`, accountName: "Banque", currency: "XOF" }, incoming: { id: `${id}-in`, accountName: "Mobile money", currency: "XOF" },
});
const leg = (id: string, transferId: string) => ({ id, transferId, amountMinor: -1000, currency: "XOF" });

/** Routes the fake backend: the latest-200 list, and one handler per transfer id. */
function backend(list: () => Promise<unknown>, byId: Record<string, () => Promise<unknown>> = {}) {
  GET.mockImplementation((path: string, init: { params: { path: { id?: string } } }) => {
    if (path === LIST) return list();
    if (path === ONE) return (byId[init.params.path.id!] ?? (() => ok(transfer(init.params.path.id!))))();
    throw new Error(`unexpected GET ${path}`);
  });
}
const callsFor = (id: string) => GET.mock.calls.filter((c) => c[0] === ONE && c[1].params.path.id === id).length;

function wrapper({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <PersonalSpaceProvider space={{ id: "s", defaultCurrency: "XOF" }}>{children}</PersonalSpaceProvider>
    </QueryClientProvider>
  );
}

beforeEach(() => { GET.mockReset(); });

describe("useTransfersFor — states of the transfers behind the rows on screen", () => {
  it("is loading while the latest-200 list is loading", () => {
    backend(never);
    const { result } = renderHook(() => useTransfersFor([leg("a", "recent")]), { wrapper });
    expect(result.current.detail("recent")).toEqual({ status: "loading" });
    expect(result.current.loading).toBe(true);
    expect(result.current.failedIds).toEqual([]);
  });

  it("is loading while an older transfer is being fetched by id, ready for the listed one", async () => {
    backend(() => ok([transfer("recent")]), { old: never });
    const { result } = renderHook(() => useTransfersFor([leg("a", "recent"), leg("b", "old")]), { wrapper });
    await waitFor(() => expect(result.current.detail("recent").status).toBe("ready"));
    expect(result.current.detail("old")).toEqual({ status: "loading" });
    expect(result.current.loading).toBe(true);
    expect(result.current.failedIds).toEqual([]);
  });

  it("marks a single failed lookup as failed, with its error, never as complete", async () => {
    backend(() => ok([]), { old: () => fail() });
    const { result } = renderHook(() => useTransfersFor([leg("b", "old")]), { wrapper });
    await waitFor(() => expect(result.current.detail("old")).toEqual({ status: "failed" }));
    expect(result.current.failedIds).toEqual(["old"]);
    expect(result.current.loading).toBe(false);
    expect(result.current.error).toMatchObject({ status: 503, traceId: "trace-1" });
    expect(result.current.known.has("old")).toBe(false);
  });

  it("keeps a partial failure partial: one older transfer ready, the other failed", async () => {
    backend(() => ok([transfer("recent")]), { old1: () => ok(transfer("old1", 0)), old2: () => fail() });
    const rows = [leg("a", "recent"), leg("b", "old1"), leg("c", "old2"), leg("d", "old2")];
    const { result } = renderHook(() => useTransfersFor(rows), { wrapper });
    await waitFor(() => expect(result.current.detail("old2").status).toBe("failed"));
    expect(result.current.detail("old1")).toMatchObject({ status: "ready", transfer: { id: "old1" } });
    expect(result.current.detail("recent").status).toBe("ready");
    expect(result.current.failedIds).toEqual(["old2"]);
    // One request per missing transfer, however many legs point to it.
    expect(callsFor("old2")).toBe(1);
  });

  it("retries only what failed, and becomes ready when the retry succeeds", async () => {
    let attempts = 0;
    backend(() => ok([]), { old1: () => ok(transfer("old1")), old2: () => (++attempts === 1 ? fail() : ok(transfer("old2", 250))) });
    const { result } = renderHook(() => useTransfersFor([leg("b", "old1"), leg("c", "old2")]), { wrapper });
    await waitFor(() => expect(result.current.failedIds).toEqual(["old2"]));
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.detail("old2")).toMatchObject({ status: "ready", transfer: { feeMinor: 250 } }));
    expect(result.current.failedIds).toEqual([]);
    expect(result.current.error).toBeNull();
    expect(callsFor("old1")).toBe(1);
    expect(callsFor("old2")).toBe(2);
  });

  it("when the latest-200 list fails, every transfer on screen is failed, and retry fetches the list again", async () => {
    let attempts = 0;
    backend(() => (++attempts === 1 ? fail() : ok([transfer("recent")])));
    const { result } = renderHook(() => useTransfersFor([leg("a", "recent")]), { wrapper });
    await waitFor(() => expect(result.current.detail("recent")).toEqual({ status: "failed" }));
    expect(result.current.failedIds).toEqual(["recent"]);
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.detail("recent").status).toBe("ready"));
    expect(GET.mock.calls.filter((c) => c[0] === LIST)).toHaveLength(2);
  });

  it("makes no extra call when every transfer on screen is in the list", async () => {
    backend(() => ok([transfer("recent")]));
    const { result } = renderHook(() => useTransfersFor([leg("a", "recent"), { id: "x" }]), { wrapper });
    await waitFor(() => expect(result.current.detail("recent").status).toBe("ready"));
    expect(GET).toHaveBeenCalledTimes(1);
  });
});

describe("what the person sees", () => {
  const row = (detail: Parameters<typeof OperationRow>[0]["transfer"]) =>
    render(<ul><OperationRow op={leg("b-out", "old") as never} transfer={detail} withAccount={false} /></ul>);

  it("a leg says its details are loading, or unavailable — never a bare « Virement » with no fee", () => {
    row({ status: "loading" });
    expect(screen.getByText("Virement · chargement des détails…")).toBeInTheDocument();
    row({ status: "failed" });
    expect(screen.getByText("Virement · détails indisponibles (autre compte, frais)")).toBeInTheDocument();
    row({ status: "ready", transfer: { ...transfer("old"), outgoing: { ...transfer("old").outgoing, id: "b-out" } } as never });
    expect(screen.getByText("Vers Mobile money")).toBeInTheDocument();
    expect(screen.getByText(/500 FCFA de frais/)).toBeInTheDocument();
  });

  it("the notice counts failed transfers among the rows shown, and « Réessayer » calls retry", async () => {
    const retry = vi.fn();
    const lookup = { known: new Map(), detail: () => ({ status: "failed" as const }), loading: false, failedIds: ["old", "hidden"], error: null, retry };
    render(<TransferDetailsNotice lookup={lookup} rows={[leg("b", "old")] as never} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Les détails d'un virement n'ont pas pu être chargés.");
    expect(screen.getByRole("alert")).toHaveTextContent("les montants affichés restent exacts");
    await userEvent.setup().click(screen.getByRole("button", { name: "Réessayer" }));
    expect(retry).toHaveBeenCalledOnce();
  });

  it("the notice is absent when nothing shown has failed", () => {
    const lookup = { known: new Map(), detail: () => ({ status: "loading" as const }), loading: true, failedIds: ["hidden"], error: null, retry: vi.fn() };
    const { container } = render(<TransferDetailsNotice lookup={lookup} rows={[leg("b", "old")] as never} />);
    expect(container).toBeEmptyDOMElement();
  });
});
