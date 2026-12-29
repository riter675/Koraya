import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const GET = vi.fn();
const POST = vi.fn();
vi.mock("@/features/personal/api", async (original) => ({ ...(await original<typeof import("@/features/personal/api")>()), personalApi: { GET, POST } }));
const router = { replace: vi.fn(), refresh: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const { Arrival } = await import("./Arrival");
const { PersonalToastProvider } = await import("@/components/personal/PersonalToast");

const SPACE = { id: "11111111-1111-1111-1111-111111111111", defaultCurrency: "XOF" };
const ok = (data: unknown, status = 200) => Promise.resolve({ data, response: new Response(null, { status }) });
const fail = (status: number, code: string) => Promise.resolve({ error: { status, code }, response: new Response(null, { status }) });

/** A tiny fake backend: what the arrival creates, it lists afterwards (so resumption is exercised for real). */
function fakeBackend() {
  const sources: { id: string; name: string; type: string }[] = [];
  const accounts: { id: string; name: string; sourceType: string; currency: string; sourceId: string }[] = [];
  const declarations: unknown[] = [];
  let failNextAccount = false;
  GET.mockImplementation((path: string) => ok(path.endsWith("/accounts") ? [...accounts] : [...sources]));
  POST.mockImplementation((path: string, init: { body: Record<string, unknown>; params: { header?: Record<string, string> } }) => {
    if (path === "/api/v1/me/personal-space") return ok({ ...SPACE, created: true }, 201);
    if (path.endsWith("/sources")) {
      const s = { id: `s${sources.length + 1}`, name: String(init.body.name), type: String(init.body.type) };
      sources.push(s);
      return ok(s, 201);
    }
    if (path.endsWith("/accounts")) {
      if (failNextAccount) { failNextAccount = false; return fail(503, "SERVICE_UNAVAILABLE"); }
      const src = sources.find((x) => x.id === init.body.sourceId)!;
      const a = { id: `a${accounts.length + 1}`, name: String(init.body.name), sourceType: src.type, currency: String(init.body.currency), sourceId: src.id };
      accounts.push(a);
      return ok(a, 201);
    }
    if (path.endsWith("/balance-declarations")) {
      declarations.push({ ...init.body, key: init.params.header?.["Idempotency-Key"] });
      return ok({ id: "d1", balanceMinor: init.body.balanceMinor, currency: "XOF", asOfDate: init.body.asOfDate }, 201);
    }
    throw new Error(`unexpected POST ${path}`);
  });
  return { sources, accounts, declarations, failAccountOnce: () => { failNextAccount = true; } };
}

function renderArrival(space: typeof SPACE | null) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}><PersonalToastProvider><Arrival space={space} /></PersonalToastProvider></QueryClientProvider>,
  );
}

describe("Arrival", () => {
  beforeEach(() => { GET.mockReset(); POST.mockReset(); router.replace.mockReset(); router.refresh.mockReset(); });

  it("walks welcome → privacy → accounts, opens the space and creates the ticked accounts", async () => {
    const backend = fakeBackend();
    const user = userEvent.setup();
    renderArrival(null);
    await user.click(screen.getByRole("button", { name: "Commencer" }));
    expect(screen.getByRole("heading", { name: /personne d'autre ne voit/ })).toHaveFocus();
    await user.click(screen.getByRole("button", { name: "Continuer" }));
    expect(screen.getByRole("checkbox", { name: "Espèces" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Autre devise" })).not.toBeChecked();
    await user.click(screen.getByRole("checkbox", { name: "Banque" }));
    await user.click(screen.getByRole("button", { name: "Ouvrir mon espace" }));

    expect(await screen.findByRole("heading", { name: "Deux modules : espèces, mobile money." })).toBeInTheDocument();
    expect(POST.mock.calls.filter((c) => c[0] === "/api/v1/me/personal-space")).toHaveLength(1);
    expect(backend.accounts.map((a) => `${a.name}/${a.sourceType}/${a.currency}`)).toEqual(["Espèces/CASH/XOF", "Mobile money/MOBILE_MONEY/XOF"]);
  });

  it("refuses to open with nothing ticked", async () => {
    fakeBackend();
    const user = userEvent.setup();
    renderArrival(SPACE);
    for (const name of ["Espèces", "Mobile money", "Banque"]) await user.click(screen.getByRole("checkbox", { name }));
    expect(screen.getByRole("button", { name: "Créer mes comptes" })).toBeDisabled();
    expect(screen.getByText("Cochez au moins un compte.")).toBeInTheDocument();
  });

  it("shows the backend's error and resumes on retry without duplicating anything", async () => {
    const backend = fakeBackend();
    backend.failAccountOnce();
    const user = userEvent.setup();
    renderArrival(null);
    await user.click(screen.getByRole("button", { name: "Commencer" }));
    await user.click(screen.getByRole("button", { name: "Continuer" }));
    await user.click(screen.getByRole("button", { name: "Ouvrir mon espace" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Le serveur n'a pas pu répondre.");

    await user.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(await screen.findByRole("heading", { name: /^Trois modules/ })).toBeInTheDocument();
    expect(backend.sources.map((s) => s.name)).toEqual(["Espèces", "Mobile money", "Banque"]);
    expect(backend.accounts.map((a) => a.name)).toEqual(["Espèces", "Mobile money", "Banque"]);
  });

  it("resumes at the account choice when the space exists, with its currency fixed", async () => {
    fakeBackend();
    renderArrival(SPACE);
    expect(screen.getByRole("heading", { name: "Où est votre argent aujourd'hui ?" })).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Devise principale" })).not.toBeInTheDocument();
    expect(screen.getByText("FCFA (XOF)")).toBeInTheDocument();
  });

  it("declares what was typed, keeps one idempotency key per intent, then opens the home", async () => {
    const backend = fakeBackend();
    const user = userEvent.setup();
    renderArrival(SPACE);
    for (const name of ["Mobile money", "Banque"]) await user.click(screen.getByRole("checkbox", { name }));
    await user.click(screen.getByRole("button", { name: "Créer mes comptes" }));
    await user.click(await screen.findByRole("button", { name: "Déclarer mes soldes" }));

    for (const k of ["1", "8", "5", "0", "0"]) await user.click(screen.getByRole("button", { name: k }));
    expect(screen.getByLabelText("Montant saisi")).toHaveTextContent("18 500 FCFA");
    // First attempt fails (network): the retry must reuse the same key.
    POST.mockImplementationOnce(() => fail(503, "SERVICE_UNAVAILABLE"));
    await user.click(screen.getByRole("button", { name: "Enregistrer ce solde" }));
    await user.click(await screen.findByRole("button", { name: "Réessayer" }));

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/app/personnel", { scroll: true }));
    expect(router.refresh).toHaveBeenCalled();
    const sent = POST.mock.calls.filter((c) => String(c[0]).endsWith("/balance-declarations"));
    expect(sent).toHaveLength(2);
    expect(sent[0]![1].params.header["Idempotency-Key"]).toBe(sent[1]![1].params.header["Idempotency-Key"]);
    expect(backend.declarations).toEqual([expect.objectContaining({ balanceMinor: 18_500 })]);
    expect(await screen.findByText("Solde déclaré : 18 500 FCFA")).toBeInTheDocument();
  });

  it("changing the amount after a failure starts a new intent", async () => {
    fakeBackend();
    const user = userEvent.setup();
    renderArrival(SPACE);
    for (const name of ["Mobile money", "Banque"]) await user.click(screen.getByRole("checkbox", { name }));
    await user.click(screen.getByRole("button", { name: "Créer mes comptes" }));
    await user.click(await screen.findByRole("button", { name: "Déclarer mes soldes" }));
    await user.click(screen.getByRole("button", { name: "5" }));
    POST.mockImplementationOnce(() => fail(503, "SERVICE_UNAVAILABLE"));
    await user.click(screen.getByRole("button", { name: "Enregistrer ce solde" }));
    await screen.findByRole("alert");
    await user.click(screen.getByRole("button", { name: "0" }));
    await user.click(screen.getByRole("button", { name: "Enregistrer ce solde" }));
    await waitFor(() => expect(router.replace).toHaveBeenCalled());
    const sent = POST.mock.calls.filter((c) => String(c[0]).endsWith("/balance-declarations"));
    expect(sent.map((c) => c[1].body.balanceMinor)).toEqual([5, 50]);
    expect(sent[0]![1].params.header["Idempotency-Key"]).not.toBe(sent[1]![1].params.header["Idempotency-Key"]);
  });

  it("« Plus tard » leaves without declaring anything", async () => {
    const backend = fakeBackend();
    const user = userEvent.setup();
    renderArrival(SPACE);
    await user.click(screen.getByRole("button", { name: "Créer mes comptes" }));
    await user.click(await screen.findByRole("button", { name: "Plus tard" }));
    expect(router.replace).toHaveBeenCalledWith("/app/personnel", { scroll: true });
    expect(backend.declarations).toEqual([]);
  });
});
