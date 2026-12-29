import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const GET = vi.fn();
const replace = vi.fn();
vi.mock("@/features/personal/api", async (original) => ({ ...(await original<typeof import("@/features/personal/api")>()), personalApi: { GET } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));
const { History } = await import("./History");
const { EMPTY_FILTER } = await import("../history");
const { PersonalSpaceProvider } = await import("../space");

const ACCOUNT = "3f0c2a5e-9b1d-4c7e-8a6f-1d2e3f4a5b6c";
const LIST = "/api/v1/organizations/{orgId}/transactions";
const ok = (data: unknown) => Promise.resolve({ data, response: new Response(null, { status: 200 }) });
const row = (i: number) => ({ id: `op-${i}`, accountName: "Espèces", currency: "XOF", bookingDate: "2026-12-01", amountMinor: -100 * i, description: `Achat ${i}`, origin: "MANUAL" });

type Query = Record<string, unknown>;
/** The fake backend: answers each page of the list; remembers the queries it was asked. */
function backend(pages: { items: object[]; totalItems: number; totalPages: number }[]) {
  GET.mockImplementation((path: string, init: { params: { query: Query } }) => {
    if (path === LIST) { const p = Number(init.params.query.page ?? 0); return ok({ ...pages[p], page: p }); }
    if (path === "/api/v1/organizations/{orgId}/accounts") return ok([{ id: ACCOUNT, name: "Espèces", currency: "XOF" }]);
    if (path === "/api/v1/organizations/{orgId}/transfers") return ok([]);
    throw new Error(`unexpected GET ${path}`);
  });
}
const listQueries = () => GET.mock.calls.filter((c) => c[0] === LIST).map((c) => c[1].params.query as Query);

function renderHistory(initial = EMPTY_FILTER) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <PersonalSpaceProvider space={{ id: "s", defaultCurrency: "XOF" }}><History initial={initial} /></PersonalSpaceProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => { GET.mockReset(); replace.mockReset(); });

describe("Historique — the backend filters, the screen only asks", () => {
  it("sends each filter to the backend and keeps it in the URL", async () => {
    backend([{ items: [row(1)], totalItems: 1, totalPages: 1 }]);
    const user = userEvent.setup();
    renderHistory();
    expect(await screen.findByText("Achat 1")).toBeInTheDocument();
    expect(listQueries()[0]).toEqual({ page: 0, size: 50 });

    await user.click(screen.getByRole("radio", { name: "Sorties" }));
    await user.selectOptions(screen.getByLabelText("État"), "Exclues des totaux");
    await user.selectOptions(await screen.findByLabelText("Compte"), ACCOUNT);
    await waitFor(() => expect(listQueries().at(-1)).toEqual({ page: 0, size: 50, direction: "DEBIT", excluded: true, cancelled: false, accountId: ACCOUNT }));
    expect(replace).toHaveBeenLastCalledWith(`/app/personnel/historique?compte=${ACCOUNT}&sens=sorties&etat=exclues`, { scroll: false });
  });

  it("searches once typing pauses, not on every key", async () => {
    backend([{ items: [row(1)], totalItems: 1, totalPages: 1 }]);
    const user = userEvent.setup();
    renderHistory();
    await screen.findByText("Achat 1");
    await user.type(screen.getByLabelText("Rechercher"), "taxi");
    await waitFor(() => expect(listQueries().at(-1)).toMatchObject({ q: "taxi" }));
    expect(listQueries().filter((q) => typeof q.q === "string")).toEqual([{ page: 0, size: 50, q: "taxi" }]);
  });

  it("shows the backend's total and loads the next page on « Voir plus »", async () => {
    backend([
      { items: Array.from({ length: 50 }, (_, i) => row(i + 1)), totalItems: 51, totalPages: 2 },
      { items: [row(51)], totalItems: 51, totalPages: 2 },
    ]);
    const user = userEvent.setup();
    renderHistory();
    expect(await screen.findByText("51 opérations, 50 affichées")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Voir plus" }));
    expect(await screen.findByText("Achat 51")).toBeInTheDocument();
    expect(listQueries().at(-1)).toEqual({ page: 1, size: 50 });
    expect(screen.getByText("51 opérations")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Voir plus" })).not.toBeInTheDocument();
  });

  it("says when a filter matches nothing, and offers to clear it", async () => {
    backend([{ items: [], totalItems: 0, totalPages: 0 }]);
    const user = userEvent.setup();
    renderHistory({ ...EMPTY_FILTER, state: "cancelled" });
    expect(await screen.findByText("Aucune opération ne correspond")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Effacer les filtres" }));
    await waitFor(() => expect(replace).toHaveBeenLastCalledWith("/app/personnel/historique", { scroll: false }));
  });

  it("links every row to its operation page", async () => {
    backend([{ items: [row(7)], totalItems: 1, totalPages: 1 }]);
    renderHistory();
    expect(await screen.findByRole("link", { name: /Achat 7/u })).toHaveAttribute("href", "/app/personnel/operations/op-7");
  });
});
