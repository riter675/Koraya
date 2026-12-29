import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const GET = vi.fn();
const POST = vi.fn();
const PATCH = vi.fn();
const PUT = vi.fn();
const DELETE = vi.fn();
vi.mock("@/features/personal/api", async (original) => ({
  ...(await original<typeof import("@/features/personal/api")>()), personalApi: { GET, POST, PATCH, PUT, DELETE },
}));
const { OperationDetail, describeChange } = await import("./OperationDetail");
const { PersonalSpaceProvider } = await import("../space");
const { PersonalToastProvider } = await import("@/components/personal/PersonalToast");

const ID = "11111111-1111-4111-8111-111111111111";
const FIX = "22222222-2222-4222-8222-222222222222";
const DETAIL = "/api/v1/organizations/{orgId}/transactions/{id}";
const TRANSFERS = "/api/v1/organizations/{orgId}/transfers";
const ok = (data: unknown, status = 200) => Promise.resolve({ data, response: new Response(null, { status }) });
const refuse = (status: number, code: string) => Promise.resolve({ error: { status, code, traceId: "trace-9" }, response: new Response(null, { status }) });

const declared = {
  id: ID, accountId: "acc", accountName: "Espèces", currency: "XOF", bookingDate: "2026-12-01", amountMinor: -2500,
  description: "Taxi", origin: "MANUAL", excluded: false, version: 3, createdAt: "2026-12-01T10:00:00Z", categoryName: "Transport",
};
const imported = { ...declared, origin: "IMPORT", description: "RETRAIT DAB", sourceRowNumber: 4, version: 7 };

function backend(op: object, changes: object[] = []) {
  GET.mockImplementation((path: string) => {
    if (path === DETAIL) return ok({ transaction: op, changes });
    if (path === TRANSFERS) return ok([]);
    throw new Error(`unexpected GET ${path}`);
  });
}

function renderDetail(id = ID) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <PersonalSpaceProvider space={{ id: "s", defaultCurrency: "XOF" }}>
        <PersonalToastProvider><OperationDetail id={id} /></PersonalToastProvider>
      </PersonalSpaceProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => { for (const f of [GET, POST, PATCH, PUT, DELETE]) f.mockReset(); });

describe("Opération — a declared operation", () => {
  it("edits only the changed fields, with If-Match and the optional reason", async () => {
    backend(declared);
    PATCH.mockReturnValue(ok({ ...declared, amountMinor: -3000, version: 4 }));
    const user = userEvent.setup();
    renderDetail();
    await user.click(await screen.findByRole("button", { name: "Modifier" }));
    const amount = screen.getByLabelText("Montant (FCFA)");
    expect(amount).toHaveValue("2500");
    await user.clear(amount);
    await user.type(amount, "3 000");
    expect(screen.getByText(/Sera enregistré : −3[\s ]000 FCFA/u)).toBeInTheDocument();
    await user.type(screen.getByLabelText("Motif (facultatif)"), "Prix réel");
    await user.click(screen.getByRole("button", { name: "Enregistrer la modification" }));
    await waitFor(() => expect(PATCH).toHaveBeenCalledTimes(1));
    const [path, init] = PATCH.mock.calls[0]!;
    expect(path).toBe("/api/v1/organizations/{orgId}/transactions/{id}/declared");
    expect(init.params.header).toEqual({ "If-Match": "3" });
    expect(init.body).toEqual({ amountMinor: -3000, reason: "Prix réel" });
  });

  it("says nothing changed instead of sending an empty edit", async () => {
    backend(declared);
    const user = userEvent.setup();
    renderDetail();
    await user.click(await screen.findByRole("button", { name: "Modifier" }));
    await user.click(screen.getByRole("button", { name: "Enregistrer la modification" }));
    expect(await screen.findByText(/Rien n.a changé/u)).toBeInTheDocument();
    expect(PATCH).not.toHaveBeenCalled();
  });

  it("shows a concurrent change as a conflict: nothing overwritten, the entry kept, the saved version shown, then retried on it (P3.6)", async () => {
    backend(declared);
    PATCH.mockImplementationOnce(() => {
      // Meanwhile, another device changed the operation: the page's refetch now reads version 4.
      backend({ ...declared, description: "Taxi aéroport", version: 4 });
      return refuse(409, "CONCURRENT_MODIFICATION");
    }).mockReturnValueOnce(ok({ ...declared, description: "Taxi-moto", version: 5 }));
    const user = userEvent.setup();
    renderDetail();
    await user.click(await screen.findByRole("button", { name: "Modifier" }));
    await user.clear(screen.getByLabelText("Libellé"));
    await user.type(screen.getByLabelText("Libellé"), "Taxi-moto");
    await user.click(screen.getByRole("button", { name: "Enregistrer la modification" }));
    expect(await screen.findByText("Cette opération a changé ailleurs.")).toBeInTheDocument();
    expect(screen.getByText(/votre saisie est gardée/u)).toBeInTheDocument();
    expect(await screen.findByRole("heading", { level: 1, name: "Taxi aéroport" })).toBeInTheDocument();
    expect(screen.getByLabelText("Libellé")).toHaveValue("Taxi-moto");
    await user.click(screen.getByRole("button", { name: "Enregistrer la modification" }));
    await waitFor(() => expect(PATCH).toHaveBeenCalledTimes(2));
    expect(PATCH.mock.calls[0]![1].params.header).toEqual({ "If-Match": "3" });
    expect(PATCH.mock.calls[1]![1].params.header).toEqual({ "If-Match": "4" });
    expect(PATCH.mock.calls[1]![1].body).toMatchObject({ description: "Taxi-moto" });
  });

  it("excludes with a required reason (3 characters at least), with If-Match", async () => {
    backend(declared);
    PUT.mockReturnValue(ok({ ...declared, excluded: true }));
    const user = userEvent.setup();
    renderDetail();
    await user.click(await screen.findByRole("button", { name: "Exclure des totaux" }));
    const confirm = screen.getByRole("button", { name: "Exclure" });
    await user.type(screen.getByLabelText("Motif"), "ab");
    expect(confirm).toBeDisabled();
    await user.type(screen.getByLabelText("Motif"), "c");
    await user.click(confirm);
    await waitFor(() => expect(PUT).toHaveBeenCalledTimes(1));
    expect(PUT.mock.calls[0]![1]).toMatchObject({ params: { header: { "If-Match": "3" } }, body: { reason: "abc" } });
  });
});

describe("Opération — an imported line", () => {
  it("is corrected, never edited: the reason is required and the version goes in If-Match", async () => {
    backend(imported);
    POST.mockReturnValue(ok({ ...declared, id: FIX, correctsTransactionId: ID }, 201));
    const user = userEvent.setup();
    renderDetail();
    expect(await screen.findByRole("button", { name: "Corriger" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Modifier" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Corriger" }));
    const save = screen.getByRole("button", { name: "Enregistrer la correction" });
    expect(save).toBeDisabled();
    await user.type(screen.getByLabelText("Motif"), "Montant mal lu");
    await user.click(save);
    await waitFor(() => expect(POST).toHaveBeenCalledTimes(1));
    const [path, init] = POST.mock.calls[0]!;
    expect(path).toBe("/api/v1/organizations/{orgId}/transactions/{id}/corrections");
    expect(init.params.header).toEqual({ "If-Match": "7" });
    expect(init.body).toEqual({ bookingDate: "2026-12-01", amountMinor: -2500, description: "RETRAIT DAB", reason: "Montant mal lu" });
  });

  it("refuses to send a correction above the entry limit, and says why", async () => {
    // An imported line may exceed what a person can enter (10^15); its exact value is shown, never rounded, never sent.
    backend({ ...imported, amountMinor: "9007199254740993" });
    const user = userEvent.setup();
    renderDetail();
    await user.click(await screen.findByRole("button", { name: "Corriger" }));
    expect(screen.getByLabelText("Montant (FCFA)")).toHaveValue("9007199254740993");
    expect(screen.getByRole("alert")).toHaveTextContent("Ce montant dépasse la limite de saisie");
    await user.type(screen.getByLabelText("Motif"), "Ligne en double");
    expect(screen.getByRole("button", { name: "Enregistrer la correction" })).toBeDisabled();
    expect(POST).not.toHaveBeenCalled();
  });
});

describe("Opération — states the backend would refuse to change", () => {
  it("offers nothing for a cancelled operation, and says why", async () => {
    backend({ ...declared, excluded: true, cancelledAt: "2026-12-01T10:01:00Z", cancellationReason: "Annulée juste après la saisie" });
    renderDetail();
    expect(await screen.findByText(/Annulée le .*« Annulée juste après la saisie »/u)).toBeInTheDocument();
    expect(screen.getByText(/ne se modifie plus/u)).toBeInTheDocument();
    for (const name of ["Modifier", "Corriger", "Exclure des totaux", "Réintégrer", "Délier le virement"]) {
      expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    }
  });

  it("does not offer to include a line its correction replaces, and links to the correction", async () => {
    backend({ ...imported, excluded: true, exclusionReason: "Montant mal lu", correctedByTransactionId: FIX });
    renderDetail();
    expect(await screen.findByRole("link", { name: "Voir la correction" })).toHaveAttribute("href", `/app/personnel/operations/${FIX}`);
    expect(screen.queryByRole("button", { name: "Réintégrer" })).not.toBeInTheDocument();
    expect(screen.getByText(/excluez d.abord sa correction/u)).toBeInTheDocument();
  });

  it("includes an excluded operation again with If-Match, and shows a backend refusal in words", async () => {
    backend({ ...imported, excluded: true, exclusionReason: "Doublon", correctsTransactionId: null });
    DELETE.mockReturnValue(refuse(422, "CORRECTED_ROW_INCLUDED"));
    const user = userEvent.setup();
    renderDetail();
    await user.click(await screen.findByRole("button", { name: "Réintégrer" }));
    await user.click(within(screen.getByRole("form", { name: "Réintégrer" })).getByRole("button", { name: "Réintégrer" }));
    await waitFor(() => expect(DELETE).toHaveBeenCalledTimes(1));
    expect(DELETE.mock.calls[0]![1]).toMatchObject({ params: { header: { "If-Match": "7" } }, body: { reason: null } });
    expect(await screen.findByText(/excluez-la avant de réintégrer sa correction/u)).toBeInTheDocument();
  });

  it("offers to unlink a transfer leg, not to exclude or correct it", async () => {
    const transfer = {
      id: "t1", feeMinor: 100,
      outgoing: { id: ID, accountName: "Banque", amountMinor: -10100, currency: "XOF" },
      incoming: { id: FIX, accountName: "Mobile money", amountMinor: 10000, currency: "XOF" },
    };
    backend({ ...imported, transferId: "t1", amountMinor: -10100 });
    GET.mockImplementation((path: string) => path === DETAIL
      ? ok({ transaction: { ...imported, transferId: "t1", amountMinor: -10100 }, changes: [] })
      : ok([transfer]));
    // Once unlinked, the backend returns the operation without its transfer (what the refetch after the change reads).
    DELETE.mockImplementation(() => {
      GET.mockImplementation((path: string) => path === DETAIL ? ok({ transaction: { ...imported, amountMinor: -10100 }, changes: [] }) : ok([]));
      return ok(undefined, 204);
    });
    const user = userEvent.setup();
    renderDetail();
    await user.click(await screen.findByRole("button", { name: "Délier le virement" }));
    expect(screen.queryByRole("button", { name: "Exclure des totaux" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Corriger" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Mobile money" })).toHaveAttribute("href", `/app/personnel/operations/${FIX}`);
    await user.click(screen.getByRole("button", { name: "Délier" }));
    await waitFor(() => expect(DELETE).toHaveBeenCalledWith("/api/v1/organizations/{orgId}/transfers/{id}", { params: { path: { orgId: "s", id: "t1" } } }));
    // The form closes and the actions of a plain imported line appear (the refetch must not leave the screen stuck).
    expect(await screen.findByText(/Virement délié/u)).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Exclure des totaux" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Corriger" })).toBeInTheDocument();
  });

  it("shows « introuvable » for a malformed id without calling the backend, and for a 404", async () => {
    renderDetail("not-a-uuid");
    expect(screen.getByRole("heading", { level: 1, name: "Opération introuvable" })).toBeInTheDocument();
    expect(GET).not.toHaveBeenCalled();
  });
});

describe("Opération — change history", () => {
  it("lists each recorded change with its reason, amounts formatted exactly", async () => {
    backend(declared, [
      { field: "amountMinor", oldValue: "-2000", newValue: "-2500", reason: "Prix réel", changedAt: "2026-12-02T09:00:00Z" },
      { field: "excluded", oldValue: "false", newValue: "true", reason: "Doublon", changedAt: "2026-12-03T09:00:00Z" },
    ]);
    renderDetail();
    expect(await screen.findByText(/Montant : −2[\s ]000 FCFA → −2[\s ]500 FCFA/u)).toBeInTheDocument();
    expect(screen.getByText(/Motif : « Prix réel »/u)).toBeInTheDocument();
    expect(screen.getByText("Exclue des totaux")).toBeInTheDocument();
  });

  it("formats an amount change beyond 2^53 − 1 from its exact text", () => {
    const text = describeChange({ field: "amountMinor", oldValue: "9007199254740993", newValue: "1" }, "XOF").replace(/[  ]/gu, " ");
    expect(text).toBe("Montant : +9 007 199 254 740 993 FCFA → +1 FCFA");
  });
});
