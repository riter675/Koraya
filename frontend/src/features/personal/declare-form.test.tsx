import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { useDeclareBalanceForm, type DeclareIntent } from "./declare-form";

function Harness({ submit, onSaved }: { submit: (i: DeclareIntent) => Promise<never>; onSaved: () => void }) {
  const form = useDeclareBalanceForm({ currency: "XOF", submit, onSaved });
  return <div>{form.fields}{form.error}{form.saveButton("Déclarer ce solde")}</div>;
}
const setup = (submit: ReturnType<typeof vi.fn>) => {
  const onSaved = vi.fn();
  render(<QueryClientProvider client={new QueryClient()}><Harness submit={submit as never} onSaved={onSaved} /></QueryClientProvider>);
  return { user: userEvent.setup(), onSaved };
};
const type = async (user: ReturnType<typeof userEvent.setup>, digits: string) => {
  for (const d of digits) await user.click(screen.getByRole("button", { name: new RegExp(`^${d}$`) }));
};

describe("useDeclareBalanceForm", () => {
  it("sends exactly the typed amount, negative when « découvert » is ticked", async () => {
    const submit = vi.fn().mockResolvedValue({ id: "d", balanceMinor: -1500, currency: "XOF" });
    const { user, onSaved } = setup(submit);
    expect(screen.getByRole("button", { name: "Déclarer ce solde" })).toBeDisabled();
    await type(user, "1500");
    await user.click(screen.getByRole("checkbox", { name: "Solde négatif (découvert)" }));
    expect(screen.getByLabelText("Montant saisi")).toHaveTextContent("−1 500 FCFA");
    await user.click(screen.getByRole("button", { name: "Déclarer ce solde" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(submit.mock.calls[0]![0]).toMatchObject({ balanceMinor: -1500 });
  });

  it("retries with the same Idempotency-Key, and takes a new one once the intent changes", async () => {
    const submit = vi.fn().mockRejectedValueOnce({ status: 503, code: "SERVICE_UNAVAILABLE" }).mockRejectedValueOnce({ status: 503, code: "SERVICE_UNAVAILABLE" })
      .mockResolvedValue({ id: "d", balanceMinor: 25, currency: "XOF" });
    const { user } = setup(submit);
    await type(user, "2");
    await user.click(screen.getByRole("button", { name: "Déclarer ce solde" }));
    await user.click(await screen.findByRole("button", { name: "Réessayer" }));
    await waitFor(() => expect(submit).toHaveBeenCalledTimes(2));
    await type(user, "5");
    await user.click(await screen.findByRole("button", { name: "Déclarer ce solde" }));
    await waitFor(() => expect(submit).toHaveBeenCalledTimes(3));
    const keys = submit.mock.calls.map((c) => (c[0] as DeclareIntent).idempotencyKey);
    expect(keys[0]).toBe(keys[1]);
    expect(keys[2]).not.toBe(keys[1]);
    expect((submit.mock.calls[2]![0] as DeclareIntent).balanceMinor).toBe(25);
  });

  it("sends an overdraft of exactly −10^15 as an exact integer", async () => {
    const submit = vi.fn().mockResolvedValue({ id: "d", balanceMinor: -1, currency: "XOF" });
    const { user } = setup(submit);
    await type(user, "1");
    for (let i = 0; i < 5; i++) await user.click(screen.getByRole("button", { name: /^000$/ }));
    await type(user, "0");
    await user.click(screen.getByRole("checkbox", { name: "Solde négatif (découvert)" }));
    await user.click(screen.getByRole("button", { name: "Déclarer ce solde" }));
    await waitFor(() => expect(submit).toHaveBeenCalled());
    expect((submit.mock.calls[0]![0] as DeclareIntent).balanceMinor).toBe(-1_000_000_000_000_000);
  });
});
