import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

const GET = vi.fn();
vi.mock("@/lib/api/client", async (original) => ({ ...(await original<typeof import("@/lib/api/client")>()), api: { GET } }));
const { useTransfersFor } = await import("./data");
const { PersonalSpaceProvider } = await import("./space");

const ok = (data: unknown) => Promise.resolve({ data, response: new Response(null, { status: 200 }) });
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <PersonalSpaceProvider space={{ id: "s", defaultCurrency: "XOF" }}>{children}</PersonalSpaceProvider>
  </QueryClientProvider>
);

describe("useTransfersFor (the 200 latest transfers, plus older ones on screen)", () => {
  it("looks up by id only the transfers missing from the latest-200 list", async () => {
    GET.mockImplementation((path: string, init: { params: { path: { id?: string } } }) =>
      path.endsWith("/transfers") ? ok([{ id: "recent", feeMinor: 0 }]) : ok({ id: init.params.path.id, feeMinor: 500 }));
    const rows = [{ id: "a", transferId: "recent" }, { id: "b", transferId: "old" }, { id: "c", transferId: "old" }, { id: "d" }];
    const { result } = renderHook(() => useTransfersFor(rows), { wrapper });
    await waitFor(() => expect(result.current?.get("old")?.feeMinor).toBe(500));
    expect(result.current?.get("recent")).toBeDefined();
    const byId = GET.mock.calls.filter((c) => c[0] === "/api/v1/organizations/{orgId}/transfers/{id}");
    expect(byId.map((c) => c[1].params.path.id)).toEqual(["old"]);
  });

  it("makes no extra call when every transfer on screen is in the list", async () => {
    GET.mockReset();
    GET.mockImplementation(() => ok([{ id: "recent" }]));
    const { result } = renderHook(() => useTransfersFor([{ id: "a", transferId: "recent" }]), { wrapper });
    await waitFor(() => expect(result.current?.has("recent")).toBe(true));
    expect(GET).toHaveBeenCalledTimes(1);
  });
});
