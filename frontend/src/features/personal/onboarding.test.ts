import { beforeEach, describe, expect, it, vi } from "vitest";

const GET = vi.fn();
const POST = vi.fn();
vi.mock("@/features/personal/api", async (original) => ({ ...(await original<typeof import("@/features/personal/api")>()), personalApi: { GET, POST } }));

const { accountName, ensureAccounts, modulesSentence, planAccounts, todayInLome } = await import("./onboarding");

const ok = (data: unknown) => Promise.resolve({ data, response: new Response(null, { status: 200 }) });
const SPACE = "11111111-1111-1111-1111-111111111111";

describe("arrival plan", () => {
  const cash = { kind: "cash", currency: "XOF" } as const;
  const eur = { kind: "other", currency: "EUR" } as const;

  it("names accounts deterministically so a retry finds them", () => {
    expect(accountName(cash)).toBe("Espèces");
    expect(accountName(eur)).toBe("Compte en EUR");
  });

  it("keeps an existing active account, reuses an orphan source, creates the rest", () => {
    const steps = planAccounts(
      [cash, { kind: "momo", currency: "XOF" }, { kind: "bank", currency: "XOF" }, eur],
      [
        { id: "a1", name: "Espèces", sourceType: "CASH", currency: "XOF", archived: false },
        { id: "a2", name: "Banque", sourceType: "BANK", currency: "XOF", archived: true },
      ],
      [{ id: "s-momo", name: "Mobile money", type: "MOBILE_MONEY", archived: false }],
    );
    expect(steps.map((s) => s.action)).toEqual(["existing", "create-account", "create-source-and-account", "create-source-and-account"]);
    expect(steps[1]).toMatchObject({ sourceId: "s-momo" });
  });

  it("never treats an account of another currency or type as done", () => {
    const steps = planAccounts([cash], [{ id: "a", name: "Espèces", sourceType: "CASH", currency: "EUR", archived: false }], []);
    expect(steps[0]!.action).toBe("create-source-and-account");
  });

  it("words the ready screen from the backend's accounts", () => {
    expect(modulesSentence([{ name: "Espèces" }, { name: "Mobile money" }, { name: "Banque" }])).toBe("Trois modules : espèces, mobile money, banque.");
    expect(modulesSentence([{ name: "Compte en EUR" }])).toBe("Un module : compte en EUR.");
  });

  it("dates declarations in Lomé, the backend's zone", () => {
    expect(todayInLome(new Date("2026-12-14T23:59:00Z"))).toBe("2026-12-14");
    expect(todayInLome(new Date("2026-12-15T00:00:00Z"))).toBe("2026-12-15");
  });
});

describe("ensureAccounts", () => {
  beforeEach(() => { GET.mockReset(); POST.mockReset(); });

  it("creates sources then accounts one by one, in the ticked order", async () => {
    GET.mockImplementation(() => ok([]));
    let n = 0;
    POST.mockImplementation((path: string, init: { body: { name: string } }) =>
      ok(path.endsWith("/sources") ? { id: `s${++n}` } : { id: `a-${init.body.name}`, name: init.body.name }));
    const accounts = await ensureAccounts(SPACE, [{ kind: "cash", currency: "XOF" }, { kind: "momo", currency: "XOF" }]);
    expect(POST.mock.calls.map((c) => c[0].split("/").pop())).toEqual(["sources", "accounts", "sources", "accounts"]);
    expect(POST.mock.calls[1]![1].body).toEqual({ sourceId: "s1", name: "Espèces", currency: "XOF" });
    expect(accounts.map((a) => a.name)).toEqual(["Espèces", "Mobile money"]);
  });

  it("resumes after an interruption without creating anything twice", async () => {
    // A first attempt created the cash module and the momo source, then failed.
    GET.mockImplementation((path: string) => ok(path.endsWith("/accounts")
      ? [{ id: "a-cash", name: "Espèces", sourceType: "CASH", currency: "XOF" }]
      : [{ id: "s-cash", name: "Espèces", type: "CASH" }, { id: "s-momo", name: "Mobile money", type: "MOBILE_MONEY" }]));
    POST.mockImplementation((_path: string, init: { body: { name: string } }) => ok({ id: "a-momo", name: init.body.name }));
    const accounts = await ensureAccounts(SPACE, [{ kind: "cash", currency: "XOF" }, { kind: "momo", currency: "XOF" }]);
    expect(POST).toHaveBeenCalledTimes(1);
    expect(POST.mock.calls[0]![0]).toMatch(/\/accounts$/);
    expect(POST.mock.calls[0]![1].body).toMatchObject({ sourceId: "s-momo" });
    expect(accounts.map((a) => a.id)).toEqual(["a-cash", "a-momo"]);
  });

  it("stops at the first failure, so the next attempt resumes from a known point", async () => {
    GET.mockImplementation(() => ok([]));
    POST.mockImplementationOnce(() => ok({ id: "s1" }))
      .mockImplementationOnce(() => Promise.resolve({ error: { code: "INTERNAL_ERROR", status: 500 }, response: new Response(null, { status: 500 }) }));
    await expect(ensureAccounts(SPACE, [{ kind: "cash", currency: "XOF" }, { kind: "momo", currency: "XOF" }])).rejects.toMatchObject({ status: 500 });
    expect(POST).toHaveBeenCalledTimes(2);
  });
});
