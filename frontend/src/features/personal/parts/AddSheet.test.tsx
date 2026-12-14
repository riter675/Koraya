import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const GET = vi.fn();
const POST = vi.fn();
vi.mock("@/features/personal/api", async (original) => ({ ...(await original<typeof import("@/features/personal/api")>()), personalApi: { GET, POST } }));

const { AddSheetBody } = await import("./AddSheet");
const { PersonalSpaceProvider } = await import("../space");
const { PersonalToastProvider } = await import("@/components/personal/PersonalToast");

const SPACE = { id: "11111111-1111-1111-1111-111111111111", defaultCurrency: "XOF" };
const ok = (data: unknown, status = 200) => Promise.resolve({ data, response: new Response(null, { status }) });
const fail = (status: number, code: string) => Promise.resolve({ error: { status, code }, response: new Response(null, { status }) });
const ACCOUNTS = [
  { accountId: "bank", accountName: "Banque", sourceType: "BANK", currency: "XOF", basis: "NONE" },
  { accountId: "cash", accountName: "Espèces", sourceType: "CASH", currency: "XOF", basis: "NONE" },
  { accountId: "momo", accountName: "Mobile money", sourceType: "MOBILE_MONEY", currency: "XOF", basis: "NONE" },
  { accountId: "eur", accountName: "Compte en EUR", sourceType: "OTHER", currency: "EUR", basis: "NONE" },
];
const CATEGORIES = [
  { id: "food", name: "Alimentation", kind: "EXPENSE" },
  { id: "salary", name: "Salaire et revenus", kind: "INCOME" },
  { id: "tontine", name: "Tontine", kind: "ANY" },
  { id: "old", name: "Ancienne", kind: "EXPENSE", archived: true },
];

function setup() {
  GET.mockImplementation((path: string) => ok(path.endsWith("/balances") ? { accounts: ACCOUNTS, totals: [] } : CATEGORIES));
  const onDone = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <PersonalSpaceProvider space={SPACE}>
        <PersonalToastProvider><AddSheetBody onDone={onDone} /></PersonalToastProvider>
      </PersonalSpaceProvider>
    </QueryClientProvider>,
  );
  return { user: userEvent.setup(), onDone };
}
const digits = async (user: ReturnType<typeof userEvent.setup>, keys: string) => {
  for (const k of keys.split(" ")) await user.click(screen.getByRole("button", { name: new RegExp(`^${k}$`) }));
};
const bodyOf = (path: string) => POST.mock.calls.filter((c) => c[0] === path).map((c) => c[1]);

beforeEach(() => { GET.mockReset(); POST.mockReset(); });

describe("AddSheet — income and expense", () => {
  it("records an expense as a negative amount on the cash account, with the category as fallback label", async () => {
    POST.mockImplementation((_p: string, init: { body: { amountMinor: number } }) => ok({ id: "t1", version: 0, amountMinor: init.body.amountMinor, currency: "XOF" }, 201));
    const { user, onDone } = setup();
    await screen.findByLabelText("Compte");
    expect(screen.getByLabelText("Compte")).toHaveValue("cash");
    await digits(user, "6 5 0 0");
    // Expense categories and « ANY » ones only; archived ones never.
    const options = [...(screen.getByLabelText("Catégorie") as HTMLSelectElement).options].map((o) => o.text);
    await waitFor(() => expect([...(screen.getByLabelText("Catégorie") as HTMLSelectElement).options].map((o) => o.text)).toEqual(["Sans catégorie", "Alimentation", "Tontine"]));
    expect(options).not.toContain("Ancienne");
    await user.selectOptions(screen.getByLabelText("Catégorie"), "food");
    await user.click(screen.getByRole("button", { name: "Enregistrer la dépense" }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    const [init] = bodyOf("/api/v1/organizations/{orgId}/transactions/declared");
    expect(init.body).toMatchObject({ accountId: "cash", amountMinor: -6500, description: "Alimentation", categoryId: "food" });
    expect(init.params.header["Idempotency-Key"]).toMatch(/[0-9a-f-]{36}/);
    expect(await screen.findByText("Dépense enregistrée : −6 500 FCFA")).toBeInTheDocument();
  });

  it("offers income categories for an income and sends a positive amount", async () => {
    POST.mockImplementation(() => ok({ id: "t1", version: 0, amountMinor: 1000, currency: "XOF" }, 201));
    const { user } = setup();
    await user.click(await screen.findByRole("radio", { name: "Entrée" }));
    await waitFor(() => expect([...(screen.getByLabelText("Catégorie") as HTMLSelectElement).options].map((o) => o.text)).toEqual(["Sans catégorie", "Salaire et revenus", "Tontine"]));
    await digits(user, "1 000");
    await user.click(screen.getByRole("button", { name: "Enregistrer l'entrée" }));
    await waitFor(() => expect(bodyOf("/api/v1/organizations/{orgId}/transactions/declared")[0].body).toMatchObject({ amountMinor: 1000, description: "Entrée", categoryId: null }));
  });

  it("retries with the same Idempotency-Key, and takes a new one when the amount changes", async () => {
    POST.mockImplementationOnce(() => fail(503, "SERVICE_UNAVAILABLE")).mockImplementationOnce(() => fail(503, "SERVICE_UNAVAILABLE"))
      .mockImplementation(() => ok({ id: "t1", version: 0, amountMinor: -15, currency: "XOF" }, 201));
    const { user } = setup();
    await screen.findByLabelText("Compte");
    await digits(user, "1");
    await user.click(screen.getByRole("button", { name: "Enregistrer la dépense" }));
    await user.click(await screen.findByRole("button", { name: "Réessayer" }));
    await waitFor(() => expect(POST).toHaveBeenCalledTimes(2));
    await digits(user, "5");
    await user.click(await screen.findByRole("button", { name: "Enregistrer la dépense" }));
    await waitFor(() => expect(POST).toHaveBeenCalledTimes(3));
    const keys = POST.mock.calls.map((c) => c[1].params.header["Idempotency-Key"]);
    expect(keys[0]).toBe(keys[1]);
    expect(keys[2]).not.toBe(keys[1]);
  });

  it("« Annuler » is the backend's cancellation, with the row's version and the D1 reason", async () => {
    POST.mockImplementation((path: string) => ok(path.endsWith("/cancellation") ? { id: "t1" } : { id: "t1", version: 3, amountMinor: -500, currency: "XOF" }, 201));
    const { user } = setup();
    await screen.findByLabelText("Compte");
    await digits(user, "5 0 0");
    await user.click(screen.getByRole("button", { name: "Enregistrer la dépense" }));
    await user.click(await screen.findByRole("button", { name: "Annuler" }));
    await waitFor(() => expect(bodyOf("/api/v1/organizations/{orgId}/transactions/{id}/cancellation")).toHaveLength(1));
    const [init] = bodyOf("/api/v1/organizations/{orgId}/transactions/{id}/cancellation");
    expect(init.params).toMatchObject({ path: { id: "t1" }, header: { "If-Match": "3" } });
    expect(init.body).toEqual({ reason: "Annulée juste après la saisie" });
  });
});

describe("AddSheet — amount limit", () => {
  it("sends exactly 10^15 typed at the keypad's limit, and the keypad takes no further digit", async () => {
    POST.mockImplementation((_p: string, init: { body: { amountMinor: number } }) => ok({ id: "t1", version: 0, amountMinor: init.body.amountMinor, currency: "XOF" }, 201));
    const { user } = setup();
    await screen.findByLabelText("Compte");
    await user.click(screen.getByRole("radio", { name: "Entrée" }));
    await digits(user, "1 000 000 000 000 000");
    await digits(user, "0");
    expect(screen.getByLabelText("Montant saisi")).toHaveTextContent("+1 000 000 000 000 000 FCFA");
    await user.click(screen.getByRole("button", { name: "Enregistrer l'entrée" }));
    await waitFor(() => expect(bodyOf("/api/v1/organizations/{orgId}/transactions/declared")[0].body.amountMinor).toBe(1_000_000_000_000_000));
    expect(Number.isSafeInteger(bodyOf("/api/v1/organizations/{orgId}/transactions/declared")[0].body.amountMinor)).toBe(true);
  });
});

describe("AddSheet — transfer", () => {
  const toTransfer = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(await screen.findByRole("radio", { name: "Virement" }));
    await user.selectOptions(screen.getByLabelText("De", { exact: true }), "bank");
    await user.selectOptions(screen.getByLabelText("Vers", { exact: true }), "momo");
  };

  it("in one currency without a fee, sends no received amount (the backend takes the sent one)", async () => {
    POST.mockImplementation(() => ok({ id: "x", feeMinor: null }, 201));
    const { user, onDone } = setup();
    await toTransfer(user);
    await digits(user, "5 0 000");
    await user.click(screen.getByRole("button", { name: "Vérifier le virement" }));
    expect(screen.queryByText("Frais prévus")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Valider le virement" }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(bodyOf("/api/v1/organizations/{orgId}/transfers")[0].body).toMatchObject({ fromAccountId: "bank", toAccountId: "momo", amountMinor: 50000, receivedAmountMinor: null });
  });

  it("with a fee, refuses more received than sent, previews the fee and confirms with the backend's fee", async () => {
    POST.mockImplementation(() => ok({ id: "x", feeMinor: 500, outgoing: { currency: "XOF" } }, 201));
    const { user } = setup();
    await toTransfer(user);
    await user.click(screen.getByRole("checkbox", { name: /Des frais ont été retenus/ }));
    await user.click(screen.getByRole("button", { name: /Envoyé/ }));
    await digits(user, "2 0 000");
    await user.click(screen.getByRole("button", { name: /Reçu/ }));
    await digits(user, "2 1 000");
    expect(screen.getByRole("button", { name: "Vérifier le virement" })).toBeDisabled();
    expect(screen.getByRole("alert")).toHaveTextContent("ne peut pas dépasser le montant envoyé");
    for (let i = 0; i < 5; i++) await user.click(screen.getByRole("button", { name: "Effacer le dernier chiffre" }));
    await digits(user, "1 9 5 0 0");
    await user.click(screen.getByRole("button", { name: "Vérifier le virement" }));
    expect(screen.getByText("Frais prévus").nextSibling).toHaveTextContent("500 FCFA");
    await user.click(screen.getByRole("button", { name: "Valider le virement" }));
    expect(await screen.findByText("Virement enregistré · frais 500 FCFA")).toBeInTheDocument();
    expect(bodyOf("/api/v1/organizations/{orgId}/transfers")[0].body).toMatchObject({ amountMinor: 20000, receivedAmountMinor: 19500 });
  });

  it("between currencies, asks what was received before it can be checked", async () => {
    POST.mockImplementation(() => ok({ id: "x", feeMinor: null }, 201));
    const { user } = setup();
    await toTransfer(user);
    await user.selectOptions(screen.getByLabelText("Vers", { exact: true }), "eur");
    expect(screen.queryByRole("checkbox", { name: /Des frais/ })).toBeNull();
    await digits(user, "6 5 6 0 0");
    expect(screen.getByRole("button", { name: "Vérifier le virement" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: /Reçu/ }));
    await digits(user, "1 0 0");
    await user.click(screen.getByRole("button", { name: "Vérifier le virement" }));
    await user.click(screen.getByRole("button", { name: "Valider le virement" }));
    await waitFor(() => expect(bodyOf("/api/v1/organizations/{orgId}/transfers")[0].body).toMatchObject({ amountMinor: 65600, receivedAmountMinor: 10000 }));
  });

  it("refuses the same account on both sides, and « Annuler » cancels the transfer on the backend", async () => {
    POST.mockImplementation(() => ok({ id: "x", feeMinor: null }, 201));
    const { user } = setup();
    await toTransfer(user);
    await user.selectOptions(screen.getByLabelText("Vers", { exact: true }), "bank");
    await digits(user, "1 000");
    expect(screen.getByText("Choisissez deux comptes différents.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Vérifier le virement" })).toBeDisabled();
    await user.selectOptions(screen.getByLabelText("Vers", { exact: true }), "cash");
    await digits(user, "1 000");
    await user.click(screen.getByRole("button", { name: "Vérifier le virement" }));
    await user.click(screen.getByRole("button", { name: "Valider le virement" }));
    await user.click(await screen.findByRole("button", { name: "Annuler" }));
    await waitFor(() => expect(bodyOf("/api/v1/organizations/{orgId}/transfers/{id}/cancellation")[0]).toMatchObject({
      params: { path: { id: "x" } }, body: { reason: "Annulé juste après la saisie" },
    }));
  });
});
