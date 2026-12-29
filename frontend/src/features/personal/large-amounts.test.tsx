import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

// Node's Request, unlike a browser's, cannot resolve the same-origin "/bff/…" URL: resolve it against a test origin.
// The client takes Request when it is created, so this runs before the Personnel modules are imported.
class SameOriginRequest extends Request {
  constructor(input: RequestInfo | URL, init?: RequestInit) {
    super(typeof input === "string" && input.startsWith("/") ? new URL(input, "http://localhost") : input, init);
  }
}
vi.stubGlobal("Request", SameOriginRequest);
const { PersonalToastProvider } = await import("@/components/personal/PersonalToast");
const { AnimatedMoney } = await import("@/components/personal/AnimatedMoney");
const { PersonalSpaceProvider } = await import("./space");
const { AccountDetail } = await import("./screens/AccountDetail");

/**
 * Amounts beyond 2^53 − 1, end to end inside the web: the backend's raw JSON text (as Jackson writes a Kotlin Long)
 * goes through the real Personnel client, its lossless reader, the data hooks and the screen. Two imported lines of
 * 2^53 − 1 FCFA (the backend's per-line import cap) on an account declared at 1 FCFA give an estimate of
 * 18 014 398 509 481 983: JSON.parse alone would show …984.
 */
const BANK = "22222222-2222-4222-8222-222222222222";
const LINE = "9007199254740991";
const BALANCES = `{"nature":"ESTIMATED_FROM_DECLARATIONS_NOT_A_VERIFIED_BALANCE","accounts":[{"accountId":"${BANK}","accountName":"Banque",
"sourceType":"BANK","currency":"XOF","basis":"DECLARED_PLUS_FLOWS","declaredBalanceMinor":1,"declaredAsOf":"2026-11-30",
"declarationId":"33333333-3333-4333-8333-333333333333","flowsSinceMinor":18014398509481982,"operationsSince":2,
"estimatedBalanceMinor":18014398509481983,"lastOperationDate":"2026-12-10"}],
"totals":[{"currency":"XOF","estimatedBalanceMinor":18014398509481983,"accountsWithEstimate":1,"accountsWithoutBalance":0}],"archivedAccountsLeftOut":0}`;
const op = (n: number) => `{"id":"4444444${n}-4444-4444-8444-444444444444","accountId":"${BANK}","bookingDate":"2026-12-10","amountMinor":${LINE},
"currency":"XOF","description":"Vente terrain ${n}","importJobId":"55555555-5555-4555-8555-555555555555","version":0}`;
const OPERATIONS = `{"items":[${op(1)},${op(2)}],"page":0,"size":50,"totalElements":2,"totalPages":1}`;

function backend(url: string): string {
  if (url.includes("/balances")) return BALANCES;
  if (url.includes("/transactions")) return OPERATIONS;
  if (url.includes("/transfers") || url.includes("/balance-declarations")) return "[]";
  throw new Error(`unexpected request ${url}`);
}

const plain = (s: string | null) => (s ?? "").replace(/[  ]/g, " ");

function wrapper({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <PersonalSpaceProvider space={{ id: "11111111-1111-4111-8111-111111111111", defaultCurrency: "XOF" }}>
        <PersonalToastProvider>{children}</PersonalToastProvider>
      </PersonalSpaceProvider>
    </QueryClientProvider>
  );
}

describe("amounts beyond 2^53 − 1 on a Personnel screen", () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.stubGlobal("Request", SameOriginRequest); });

  it("the account page shows the backend's estimate and its parts digit for digit", async () => {
    const fetch = vi.fn(async (request: Request) =>
      new Response(backend(request.url), { status: 200, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", fetch);
    expect(JSON.parse("18014398509481983")).toBe(18014398509481984); // what a plain reader would show

    render(<AccountDetail accountId={BANK} />, { wrapper });

    const head = await screen.findByRole("heading", { level: 1, name: "Banque" });
    expect(plain(head.parentElement!.querySelector(".ps-display")!.textContent)).toBe("18 014 398 509 481 983 FCFA");
    const calc = screen.getByRole("region", { name: "Comment ce solde est estimé" });
    expect(plain(within(calc).getByText(/opération\(s\) depuis/).nextElementSibling!.textContent)).toBe("+18 014 398 509 481 982 FCFA");
    expect(plain(within(calc).getByText("= estimé").nextElementSibling!.textContent)).toBe("18 014 398 509 481 983 FCFA");
    await waitFor(() => expect(screen.getAllByText(/Vente terrain/)).toHaveLength(2));
    for (const row of screen.getAllByText(/Vente terrain/)) {
      expect(plain(row.closest("li")!.querySelector(".ps-op-amount")!.textContent)).toBe("+9 007 199 254 740 991 FCFA");
    }
    expect(document.body.textContent).not.toMatch(/481[   ]?984/);
  });

  it("the animated home figure shows a decimal-string amount exactly, to sight and to screen readers", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query }));
    const { container, rerender } = render(<AnimatedMoney amountMinor="18014398509481983" currency="XOF" />);
    expect(plain(container.querySelector("[aria-hidden]")!.textContent)).toBe("18 014 398 509 481 983 FCFA");
    expect(plain(container.querySelector(".sr-only")!.textContent)).toBe("18 014 398 509 481 983 FCFA");
    rerender(<AnimatedMoney amountMinor="18014398509481985" currency="XOF" />);
    expect(plain(container.querySelector(".sr-only")!.textContent)).toBe("18 014 398 509 481 985 FCFA");
    return waitFor(() => expect(plain(container.querySelector("[aria-hidden]")!.textContent)).toBe("18 014 398 509 481 985 FCFA"));
  });
});
