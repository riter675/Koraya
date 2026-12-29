import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The refusal message of the amount conversion, seen in the sheet itself.
 *
 * The keypad stops at 10^15 and the save buttons check the same limit, so no real typing reaches the conversion with
 * an out-of-range amount: the message is a second line of defence. To show it through the interface, this file
 * removes the first line only: the save buttons' limit check is switched off and each typed digit is worth 10^15
 * minor units. The conversion itself is the real `toApiMinor`, which must refuse, show the message and send nothing.
 */
vi.mock("../money", async (original) => {
  const actual = await original<typeof import("../money")>();
  return {
    ...actual,
    withinEntryLimit: () => true,
    entryToMinor: (entry: string, currency: string) => actual.entryToMinor(entry, currency) * 10n ** 15n,
  };
});
const GET = vi.fn();
const POST = vi.fn();
vi.mock("@/features/personal/api", async (original) => ({ ...(await original<typeof import("@/features/personal/api")>()), personalApi: { GET, POST } }));

const { AddSheetBody } = await import("./AddSheet");
const { PersonalSpaceProvider } = await import("../space");
const { PersonalToastProvider } = await import("@/components/personal/PersonalToast");

const MESSAGE = "Ce montant dépasse la limite de saisie : rien n'a été envoyé.";
const ok = (data: unknown) => Promise.resolve({ data, response: new Response(null, { status: 200 }) });
const ACCOUNTS = [
  { accountId: "bank", accountName: "Banque", sourceType: "BANK", currency: "XOF", basis: "NONE" },
  { accountId: "cash", accountName: "Espèces", sourceType: "CASH", currency: "XOF", basis: "NONE" },
  { accountId: "momo", accountName: "Mobile money", sourceType: "MOBILE_MONEY", currency: "XOF", basis: "NONE" },
];

function setup() {
  GET.mockImplementation((path: string) => ok(path.endsWith("/balances") ? { accounts: ACCOUNTS, totals: [] } : []));
  const onDone = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <PersonalSpaceProvider space={{ id: "11111111-1111-1111-1111-111111111111", defaultCurrency: "XOF" }}>
        <PersonalToastProvider><AddSheetBody onDone={onDone} /></PersonalToastProvider>
      </PersonalSpaceProvider>
    </QueryClientProvider>,
  );
  return { user: userEvent.setup(), onDone };
}
const key = (user: ReturnType<typeof userEvent.setup>, k: string) => user.click(screen.getByRole("button", { name: new RegExp(`^${k}$`) }));

beforeEach(() => { GET.mockReset(); POST.mockReset(); });

describe("AddSheet — an amount beyond the entry limit reaching the save", () => {
  it("expense: shows the refusal as an alert, sends nothing, and clears it once the amount changes", async () => {
    const { user, onDone } = setup();
    await screen.findByLabelText("Compte");
    await key(user, "2"); // 2 × 10^15 FCFA, one more than the limit allows
    expect(screen.queryByText(MESSAGE)).toBeNull();
    await user.click(screen.getByRole("button", { name: "Enregistrer la dépense" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(MESSAGE);
    expect(POST).not.toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();
    expect(screen.queryByText(/Dépense enregistrée/)).toBeNull();

    await user.click(screen.getByRole("button", { name: "Effacer le dernier chiffre" }));
    await waitFor(() => expect(screen.queryByText(MESSAGE)).toBeNull());
  });

  it("income: same refusal, nothing sent", async () => {
    const { user } = setup();
    await user.click(await screen.findByRole("radio", { name: "Entrée" }));
    await key(user, "5");
    await user.click(screen.getByRole("button", { name: "Enregistrer l'entrée" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(MESSAGE);
    expect(POST).not.toHaveBeenCalled();
  });

  it("transfer: refused at validation, after the review step, and nothing sent", async () => {
    const { user, onDone } = setup();
    await user.click(await screen.findByRole("radio", { name: "Virement" }));
    await user.selectOptions(screen.getByLabelText("De", { exact: true }), "bank");
    await user.selectOptions(screen.getByLabelText("Vers", { exact: true }), "momo");
    await key(user, "3");
    await user.click(screen.getByRole("button", { name: "Vérifier le virement" }));
    await user.click(screen.getByRole("button", { name: "Valider le virement" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(MESSAGE);
    expect(POST).not.toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();
  });
});
