import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const GET = vi.fn(), PUT = vi.fn(), POST = vi.fn(), DELETE = vi.fn();
vi.mock("@/lib/api/client", async (original) => ({ ...(await original<typeof import("@/lib/api/client")>()), api: { GET, PUT, POST, DELETE } }));
let permissions = new Set<string>();
vi.mock("@/features/organizations/useOrganization", () => ({ useOrganization: () => ({ orgId: "o1", permissions }) }));

const { FirstSteps, InsightFeedback, ReminderList, ReminderPreferences, UsageChoice } = await import("./business");
const { PersonalUsageChoice, PersonalReminders } = await import("./personal");
const { MonthReviewPage } = await import("./MonthReviewPage");
const { describeReminder, moveMonth } = await import("./wording");

const ok = (data: unknown) => Promise.resolve({ data, response: new Response(null, { status: 200 }) });
const refuse = (status: number, code: string) => Promise.resolve({ error: { status, code }, response: new Response(null, { status }) });
const show = (node: ReactNode) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{node}</QueryClientProvider>);

beforeEach(() => { for (const f of [GET, PUT, POST, DELETE]) f.mockReset(); permissions = new Set(["RECONCILIATION_APPROVE"]); });

describe("first steps", () => {
  const view = { visible: true, dismissed: false, done: 1, steps: [{ key: "ACCOUNT_ADDED", done: true }, { key: "STATEMENT_IMPORTED", done: false }] };
  it("links only what is left and disappears when hidden", async () => {
    GET.mockImplementation(() => ok(view));
    POST.mockImplementation(() => ok({ ...view, visible: false, dismissed: true }));
    show(<FirstSteps orgId="o1" />);
    expect(await screen.findByRole("link", { name: "Importer un relevé" })).toHaveAttribute("href", "/app/o1/imports/new");
    expect(screen.queryByRole("link", { name: /Ajouter un compte/ })).not.toBeInTheDocument();
    expect(screen.getByText("1 sur 2")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Ne plus afficher" }));
    await waitFor(() => expect(screen.queryByText("Premiers pas")).not.toBeInTheDocument());
  });
  it("shows nothing when the read fails: the overview does not depend on it", async () => {
    GET.mockImplementation(() => refuse(503, "SERVICE_UNAVAILABLE"));
    const { container } = show(<FirstSteps orgId="o1" />);
    await waitFor(() => expect(GET).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });
});

describe("usage measurement: a free choice", () => {
  it.each([["Entreprise", <UsageChoice key="e" once />], ["Personnel", <PersonalUsageChoice key="p" once />]])("%s: two identical buttons, nothing chosen in advance", async (_, node) => {
    GET.mockImplementation(() => ok({ available: true }));
    PUT.mockImplementation((_p: string, init: { body: { granted: boolean } }) => ok({ available: true, granted: init.body.granted }));
    show(node);
    const no = await screen.findByRole("button", { name: "Refuser" }), yes = screen.getByRole("button", { name: "Accepter" });
    expect(no.className).toBe(yes.className);
    expect(no).toHaveAttribute("aria-pressed", "false"); expect(yes).toHaveAttribute("aria-pressed", "false");
    expect(PUT).not.toHaveBeenCalled();
    await userEvent.click(no);
    expect(PUT).toHaveBeenCalledWith("/api/v1/me/usage-measurement", { body: { granted: false } });
  });
  it("is not asked when KORAYA measures nothing, nor again after an answer", async () => {
    GET.mockImplementation(() => ok({ available: false }));
    const a = show(<UsageChoice once />); await waitFor(() => expect(GET).toHaveBeenCalledTimes(1)); expect(a.container).toBeEmptyDOMElement();
    GET.mockImplementation(() => ok({ available: true, granted: false }));
    const b = show(<UsageChoice once />); await waitFor(() => expect(GET).toHaveBeenCalledTimes(2)); expect(b.container).toBeEmptyDOMElement();
  });
});

describe("reminders", () => {
  it("changes one channel and keeps the other", async () => {
    const prefs = [{ kind: "APPROVALS_WAITING", inApp: true, email: false }];
    GET.mockImplementation(() => ok(prefs)); PUT.mockImplementation(() => ok([{ ...prefs[0], email: true }]));
    show(<ReminderPreferences />);
    await userEvent.click(await screen.findByRole("checkbox", { name: "Par e-mail" }));
    expect(PUT).toHaveBeenCalledWith(expect.stringContaining("{kind}"), { params: { path: { kind: "APPROVALS_WAITING" } }, body: { inApp: true, email: true } });
    await waitFor(() => expect(screen.getByRole("checkbox", { name: "Par e-mail" })).toBeChecked());
  });
  it("leads to the screen that holds the figures", () => {
    expect(describeReminder({ kind: "APPROVALS_WAITING", organizationId: "o1", organizationName: "Atelier" })).toEqual({ text: "Des dépenses attendent votre décision · Atelier", href: "/app/o1/expenses?status=SUBMITTED" });
    expect(describeReminder({ kind: "MONTHLY_SUMMARY", organizationId: "p", period: "2026-12" })).toEqual({ text: "Votre bilan est prêt : décembre 2026", href: "/app/personnel/bilan?mois=2026-12" });
    expect([moveMonth("2026-12", 1), moveMonth("2026-01", -1)]).toEqual(["2027-01", "2025-12"]);
  });
  it("keeps organization reminders out of the personal space", async () => {
    GET.mockImplementation((path: string) => ok(path.endsWith("preferences") ? [{ kind: "APPROVALS_WAITING", inApp: true, email: false }, { kind: "MONTHLY_SUMMARY", inApp: false, email: false }]
      : { unread: 1, items: [{ id: "n", kind: "APPROVALS_WAITING", organizationId: "o1", organizationName: "Atelier", read: false }] }));
    show(<PersonalReminders />);
    expect(await screen.findByRole("group", { name: "Bilan personnel du mois" })).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/Atelier|approuver/);
  });
  it("says when there is none", async () => {
    GET.mockImplementation(() => ok({ unread: 0, items: [] }));
    show(<ReminderList />);
    expect(await screen.findByText("Aucun rappel pour l'instant.")).toBeInTheDocument();
  });
});

describe("month review", () => {
  const view = { month: "2026-11", enabled: true, openItems: 1, canComplete: true, items: [{ key: "MATCHES", pending: 0 }, { key: "EXPENSES", pending: 3 }] };
  it("asks before completing with open items, and reports who completed", async () => {
    GET.mockImplementation(() => ok(view)); PUT.mockImplementation(() => ok(view));
    show(<MonthReviewPage month="2026-11" />);
    expect(await screen.findByRole("heading", { name: "novembre 2026" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "J'ai revu ce mois" }));
    expect(PUT).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Terminer quand même" }));
    expect(PUT).toHaveBeenCalledWith(expect.any(String), { params: { path: { orgId: "o1", month: "2026-11" } }, body: { acknowledgeOpenItems: true } });
  });
  it("offers no action to a role that cannot decide", async () => {
    permissions = new Set();
    GET.mockImplementation((p: string) => p.includes("feedback") ? ok({}) : ok({ ...view, canComplete: false, completedAt: "2026-12-03T08:00:00Z", completedByName: "Ama Mensah", openItemsAtCompletion: 1 }));
    show(<MonthReviewPage month="2026-11" />);
    expect(await screen.findByText(/Revu par Ama Mensah/)).toHaveTextContent("avec 1 point encore ouvert");
    expect(screen.queryByRole("button", { name: /Rouvrir|revu ce mois/ })).not.toBeInTheDocument();
  });
});

describe("feedback", () => {
  it("records a changeable answer", async () => {
    GET.mockImplementation(() => ok({ insight: "MONTH_REVIEW", period: "2026-11" }));
    PUT.mockImplementation((_p: string, i: { body: { useful: boolean } }) => ok({ useful: i.body.useful }));
    show(<InsightFeedback orgId="o1" insight="MONTH_REVIEW" period="2026-11" />);
    await userEvent.click(await screen.findByRole("button", { name: "Pas utile" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Pas utile" })).toHaveAttribute("aria-pressed", "true"));
    expect(screen.getByRole("status")).toHaveTextContent("Merci, c'est noté.");
  });
});
