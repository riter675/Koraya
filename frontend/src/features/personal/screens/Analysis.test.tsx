import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const GET = vi.fn();
vi.mock("@/features/personal/api", async (original) => ({ ...(await original<typeof import("@/features/personal/api")>()), personalApi: { GET } }));
const { Analysis } = await import("./Analysis");
const { PersonalSpaceProvider } = await import("../space");

const ANALYTICS = "/api/v1/organizations/{orgId}/personal-analytics";
const OVERVIEW = "/api/v1/organizations/{orgId}/personal-overview";
const FOOD = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const CASH = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const ok = (data: unknown) => Promise.resolve({ data, response: new Response(null, { status: 200 }) });
const spaces = (s: string) => s.replace(/[  ]/gu, " ");

/**
 * The backend's November. Deliberately, its totals are NOT the sums of its lines (expenses 9 999 while the categories
 * hold 1 000 + 2 000): a screen that added lines itself would show 3 000 somewhere, and the tests would see it.
 */
const xof = {
  currency: "XOF", incomeMinor: 50000, expensesMinor: 9999, transferFeesMinor: 500,
  byCategory: [
    { categoryId: FOOD, categoryName: "Alimentation", direction: "OUT", amountMinor: 2000, operations: 3 },
    { categoryId: null, categoryName: null, direction: "OUT", amountMinor: 1000, operations: 1 },
    { categoryId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", categoryName: "Salaire", direction: "IN", amountMinor: 50000, operations: 1 },
  ],
  byAccount: [{ accountId: CASH, accountName: "Espèces", incomeMinor: 0, expensesMinor: 2000, transferFeesMinor: 500, operations: 3 }],
  byAccountCategory: [
    { accountId: CASH, categoryId: FOOD, categoryName: "Alimentation", direction: "OUT", amountMinor: 2000, operations: 3 },
    { accountId: CASH, categoryId: null, categoryName: null, direction: "OUT", amountMinor: 500, operations: 1, transferFees: true },
  ],
  byDay: [
    { period: "2026-11-02", incomeMinor: 0, expensesMinor: 20000, transferFeesMinor: 0 },
    { period: "2026-11-03", incomeMinor: 0, expensesMinor: 1, transferFeesMinor: 500 },
  ],
  byMonth: [{ period: "2026-11", incomeMinor: 50000, expensesMinor: 9999, transferFeesMinor: 500 }],
};
const eur = { ...xof, currency: "EUR", incomeMinor: 1250, expensesMinor: 300, transferFeesMinor: 0, byCategory: [], byAccount: [], byAccountCategory: [], byDay: [], byMonth: [{ period: "2026-11", incomeMinor: 1250, expensesMinor: 300, transferFeesMinor: 0 }] };

function backend(month: object[], strip: object[] = month) {
  GET.mockImplementation((path: string, init: { params: { query: { from: string; to: string } } }) => {
    const { from, to } = init.params.query;
    if (path === ANALYTICS) return ok({ from, to, byCurrency: from === "2026-11-01" ? month : strip });
    if (path === OVERVIEW) return ok({ from, to, byCurrency: [{ currency: "XOF", incomeMinor: 50000, expensesMinor: 9999, transferFeesMinor: 500, netMinor: 39501 }] });
    throw new Error(`unexpected GET ${path}`);
  });
}

function renderAnalysis(month = "2026-11") {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <PersonalSpaceProvider space={{ id: "s", defaultCurrency: "XOF" }}><Analysis requestedMonth={month} /></PersonalSpaceProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => { GET.mockReset(); vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-14T12:00:00Z")); });
afterEach(() => { vi.useRealTimers(); });

describe("Analyse — the backend's figures, drawn and never recomputed", () => {
  it("asks the month and the six months in one call each, and shows the backend's totals as they are", async () => {
    backend([xof]);
    renderAnalysis();
    expect(await screen.findByRole("heading", { name: /Vous avez gardé 39\s501\sFCFA/u })).toBeInTheDocument();
    const queries = GET.mock.calls.filter((c) => c[0] === ANALYTICS).map((c) => c[1].params.query);
    expect(queries).toEqual(expect.arrayContaining([{ from: "2026-11-01", to: "2026-11-30" }, { from: "2026-06-01", to: "2026-11-30" }]));
    expect(spaces(screen.getByText(/Dépenses du mois/u).textContent!)).toBe("Dépenses du mois : 9 999 FCFA, et 500 FCFA de frais de virement comptés à part.");
    expect(document.body.textContent).not.toMatch(/3[\s  ]000 FCFA/u);
  });

  it("links each category to its operations of the month in the history", async () => {
    backend([xof]);
    renderAnalysis();
    expect(await screen.findByRole("link", { name: /Alimentation/u })).toHaveAttribute("href", `/app/personnel/historique?sens=sorties&etat=comptees&categorie=${FOOD}&du=2026-11-01&au=2026-11-30`);
    expect(screen.getByRole("link", { name: /Sans catégorie/u })).toHaveAttribute("href", expect.stringContaining("categorie=sans"));
    // The fee line is the backend's, apart; it has no category to open.
    expect(screen.queryByRole("link", { name: /Frais de virement/u })).not.toBeInTheDocument();
  });

  it("lists the six months in a table, with the months the backend did not return at zero", async () => {
    backend([xof]);
    renderAnalysis();
    const table = await screen.findByRole("table", { name: /par mois/u });
    const rows = within(table).getAllByRole("row");
    expect(rows).toHaveLength(7);
    expect(spaces(rows.at(-1)!.textContent!)).toBe("Novembre 202650 000 FCFA9 999 FCFA500 FCFA");
    expect(spaces(rows[1]!.textContent!)).toBe("Juin 20260 FCFA0 FCFA0 FCFA");
    expect(screen.getByRole("link", { name: /^nov\. 2026 : entrées 50\s000\sFCFA, dépenses 9\s999\sFCFA, frais de virement 500\sFCFA$/u })).toHaveAttribute("aria-current", "true");
  });

  it("shows each currency apart, never added", async () => {
    backend([eur, xof]);
    const user = userEvent.setup();
    renderAnalysis();
    await user.click(await screen.findByRole("radio", { name: "EUR" }));
    expect(spaces(screen.getByText(/Dépenses du mois/u).textContent!)).toBe("Dépenses du mois : 3,00 €.");
    expect(screen.getByText(/ne les additionne jamais/u)).toBeInTheDocument();
  });

  it("keeps every digit of a category beyond 2^53 − 1", async () => {
    backend([{ ...xof, expensesMinor: "18014398509481982", byCategory: [{ categoryId: FOOD, categoryName: "Terrain", direction: "OUT", amountMinor: "18014398509481982", operations: 2 }] }]);
    renderAnalysis();
    const line = await screen.findByRole("link", { name: /Terrain/u });
    expect(spaces(line.textContent!)).toContain("18 014 398 509 481 982 FCFA");
  });

  it("says so when nothing counted that month", async () => {
    backend([], []);
    renderAnalysis();
    expect(await screen.findByText("Rien à analyser en novembre 2026")).toBeInTheDocument();
  });
});

describe("Analyse — Flux and Jours", () => {
  it("shows an account's totals and where its money went, fees apart", async () => {
    backend([xof]);
    const user = userEvent.setup();
    renderAnalysis();
    await user.click(await screen.findByRole("tab", { name: "Flux" }));
    const account = screen.getByRole("region", { name: "Espèces" });
    expect(spaces(account.textContent!)).toContain("Dépenses− 2 000 FCFA");
    expect(within(account).getByRole("link", { name: /Alimentation/u })).toHaveAttribute("href", expect.stringContaining(`compte=${CASH}`));
    expect(within(account).getAllByText("Frais de virement")).toHaveLength(2); // the account total, then its line
  });

  it("shades each day by the backend's expenses, opens a day, and keeps the tiniest expense visible", async () => {
    backend([xof]);
    const user = userEvent.setup();
    renderAnalysis();
    await user.click(await screen.findByRole("tab", { name: "Jours" }));
    const big = screen.getByRole("button", { name: /^Lundi 2 novembre 2026 : dépenses 20\s000\sFCFA$/u });
    const tiny = screen.getByRole("button", { name: /^Mardi 3 novembre 2026 : dépenses 1\sFCFA$/u });
    expect(big).toHaveAttribute("data-level", "4");
    expect(tiny).toHaveAttribute("data-level", "1");
    expect(screen.getByRole("button", { name: /^Mercredi 4 novembre 2026 : aucune dépense$/u })).toHaveAttribute("data-level", "0");
    await user.click(tiny);
    expect(tiny).toHaveAttribute("aria-pressed", "true");
    expect(spaces(screen.getByRole("heading", { level: 3, name: "Mardi 3 novembre 2026" }).parentElement!.textContent!)).toContain("Frais de virement− 500 FCFA");
    expect(screen.getByRole("link", { name: "Voir les opérations de ce jour" })).toHaveAttribute("href", "/app/personnel/historique?du=2026-11-03&au=2026-11-03");
  });

  it("does not offer the days still to come in the current month", async () => {
    backend([{ ...xof, byDay: [] }]);
    const user = userEvent.setup();
    renderAnalysis("2026-12");
    await user.click(await screen.findByRole("tab", { name: "Jours" }));
    expect(screen.getByRole("button", { name: /^Mardi 15 décembre 2026 : à venir$/u })).toBeDisabled();
    expect(screen.getByRole("button", { name: /^Lundi 14 décembre 2026 : aucune dépense$/u })).toBeEnabled();
  });
});
