import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const GET = vi.fn();
const POST = vi.fn();
const DELETE = vi.fn();
vi.mock("@/features/personal/api", async (original) => ({ ...(await original<typeof import("@/features/personal/api")>()), personalApi: { GET, POST, DELETE } }));
const downloadFile = vi.fn();
vi.mock("@/lib/api/client", async (original) => ({ ...(await original<typeof import("@/lib/api/client")>()), downloadFile }));
let user: Record<string, unknown> = {};
vi.mock("@/features/session/useSession", () => ({ useSession: () => ({ isPending: false, data: { authenticated: true, user } }) }));
const router = { replace: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const { Profile } = await import("./Profile");
const { PersonalToastProvider } = await import("@/components/personal/PersonalToast");
const { ApiError } = await import("@/lib/errors/api-error");

const ok = (data: unknown, status = 200) => Promise.resolve({ data, response: new Response(null, { status }) });
const refuse = (status: number, code: string) => Promise.resolve({ error: { status, code }, response: new Response(null, { status }) });
const SESSIONS = [
  { id: "s1", current: true, userAgent: "Mozilla/5.0 (Linux; Android 14) Chrome/131.0 Mobile", lastSeenAt: "2026-12-14T11:00:00Z", createdAt: "2026-12-01T09:00:00Z" },
  { id: "s2", current: false, userAgent: "Mozilla/5.0 (Windows NT 10.0) Firefox/133.0", lastSeenAt: "2026-12-10T08:00:00Z", createdAt: "2026-11-20T09:00:00Z" },
];

function renderProfile() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <div data-space="personal" data-personal-theme="auto"><PersonalToastProvider><Profile theme="auto" /></PersonalToastProvider></div>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  for (const f of [GET, POST, DELETE, downloadFile, router.replace]) f.mockReset();
  user = { firstName: "Ama", lastName: "Kouassi", email: "ama.kouassi@exemple.tg", mfaEnabled: false };
  GET.mockImplementation((path: string) => {
    if (path === "/api/v1/auth/sessions") return ok(SESSIONS);
    throw new Error(`unexpected GET ${path}`);
  });
});

describe("Profil (P3.6)", () => {
  it("shows who is signed in with the address masked, the way to KORAYA Entreprise, and the security state", async () => {
    renderProfile();
    expect(screen.getByText("AK")).toBeInTheDocument();
    expect(screen.getByText("Ama Kouassi")).toBeInTheDocument();
    expect(screen.getByText("a•••@exemple.tg · espace personnel")).toBeInTheDocument();
    expect(document.body.textContent).not.toContain("ama.kouassi@");
    expect(screen.getByRole("link", { name: /Vous gérez une activité \?/u })).toHaveAttribute("href", "/app");
    expect(screen.getByRole("button", { name: /Double authentification.*désactivée/u })).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: /Sessions et appareils.*2/u })).toBeInTheDocument();
  });

  it("closes another session, never the current one", async () => {
    DELETE.mockReturnValue(ok(undefined, 204));
    const u = userEvent.setup();
    renderProfile();
    await u.click(await screen.findByRole("button", { name: /Sessions et appareils/u }));
    const sheet = screen.getByRole("dialog", { name: "Sessions et appareils" });
    expect(within(sheet).getByText("Cet appareil")).toBeInTheDocument();
    const buttons = within(sheet).getAllByRole("button", { name: /^Fermer la session/u });
    expect(buttons).toHaveLength(1);
    await u.click(buttons[0]!);
    await waitFor(() => expect(DELETE).toHaveBeenCalledWith("/api/v1/auth/sessions/{id}", { params: { path: { id: "s2" } } }));
  });

  it("changes the password through the backend, which gives the reason of a refusal", async () => {
    POST.mockReturnValueOnce(refuse(400, "WEAK_PASSWORD")).mockReturnValueOnce(ok(undefined, 204));
    const u = userEvent.setup();
    renderProfile();
    await u.click(screen.getByRole("button", { name: /Mot de passe/u }));
    await u.type(screen.getByLabelText("Mot de passe actuel"), "ancien-mot-de-passe");
    await u.type(screen.getByLabelText("Nouveau mot de passe"), "court");
    expect(screen.getByRole("button", { name: "Changer le mot de passe" })).toBeDisabled();
    await u.type(screen.getByLabelText("Nouveau mot de passe"), "-mais-pas-assez");
    await u.click(screen.getByRole("button", { name: "Changer le mot de passe" }));
    expect(await screen.findByText(/Mot de passe trop faible/u)).toBeInTheDocument();
    await u.click(screen.getByRole("button", { name: "Changer le mot de passe" }));
    await waitFor(() => expect(POST).toHaveBeenCalledTimes(2));
    expect(POST).toHaveBeenLastCalledWith("/api/v1/auth/password/change", { body: { currentPassword: "ancien-mot-de-passe", newPassword: "court-mais-pas-assez" } });
    expect(await screen.findByText(/Mot de passe changé/u)).toBeInTheDocument();
  });

  it("enrols the second factor: the QR is drawn in the page, the key stays masked, then the recovery codes", async () => {
    POST.mockImplementation((path: string) => {
      if (path === "/api/v1/auth/mfa/totp/enroll") return ok({ secret: "JBSWY3DPEHPK3PXP", otpauthUri: "otpauth://totp/KORAYA:a?secret=JBSWY3DPEHPK3PXP" });
      if (path === "/api/v1/auth/mfa/totp/activate") return ok({ recoveryCodes: ["aaaa-1111", "bbbb-2222"] });
      throw new Error(path);
    });
    const u = userEvent.setup();
    renderProfile();
    await u.click(screen.getByRole("button", { name: /Double authentification/u }));
    await u.click(screen.getByRole("button", { name: "Activer la double authentification" }));
    expect(await screen.findByTitle("Code QR d'activation")).toBeInTheDocument();
    expect(document.body.textContent).not.toContain("JBSW");
    await u.type(screen.getByLabelText("Code de l'application"), "123 456");
    await u.click(screen.getByRole("button", { name: "Activer" }));
    expect(POST).toHaveBeenLastCalledWith("/api/v1/auth/mfa/totp/activate", { body: { code: "123456" } });
    expect(await screen.findByText("aaaa-1111")).toBeInTheDocument();
  });

  it("exports the backend's file, and says so when it fails", async () => {
    downloadFile.mockRejectedValueOnce(new ApiError(503, null)).mockResolvedValueOnce(undefined);
    const u = userEvent.setup();
    renderProfile();
    await u.click(screen.getByRole("button", { name: /Exporter mes données/u }));
    expect(downloadFile).toHaveBeenCalledWith("/api/v1/me/data-export", "koraya-donnees-personnelles.json");
    expect(await screen.findByText("Le serveur n'a pas pu répondre.")).toBeInTheDocument();
    await u.click(screen.getByRole("button", { name: "Réessayer" }));
    await waitFor(() => expect(downloadFile).toHaveBeenCalledTimes(2));
    expect(screen.queryByText("Le serveur n'a pas pu répondre.")).not.toBeInTheDocument();
  });

  it("keeps the theme on this device", async () => {
    const written = vi.spyOn(document, "cookie", "set");
    const u = userEvent.setup();
    renderProfile();
    expect(screen.getByRole("radio", { name: "Auto" })).toBeChecked();
    await u.click(screen.getByRole("radio", { name: "Sombre" }));
    expect(document.querySelector<HTMLElement>("[data-space='personal']")!.dataset.personalTheme).toBe("dark");
    expect(written).toHaveBeenCalledWith(expect.stringMatching(/^koraya-personal-theme=dark; Path=\/app\/personnel;/u));
    written.mockRestore();
  });

  it("closes the account only with the password, the code when enabled and the exact phrase; the backend may refuse", async () => {
    user = { ...user, mfaEnabled: true };
    POST.mockReturnValueOnce(refuse(409, "LAST_OWNER")).mockReturnValueOnce(ok({ closedAt: "2026-12-14T12:00:00Z" }));
    const u = userEvent.setup();
    renderProfile();
    await u.click(screen.getByRole("button", { name: /Fermer mon compte/u }));
    const submit = screen.getByRole("button", { name: "Fermer définitivement mon compte" });
    await u.type(screen.getByLabelText("Mot de passe"), "mot-de-passe-actuel");
    await u.type(screen.getByLabelText("Code de double authentification"), "654 321");
    await u.type(screen.getByLabelText("Recopiez « FERMER MON COMPTE »"), "fermer mon");
    expect(submit).toBeDisabled();
    await u.type(screen.getByLabelText("Recopiez « FERMER MON COMPTE »"), " compte");
    await u.click(submit);
    expect(await screen.findByText(/transférez d'abord la propriété/u)).toBeInTheDocument();
    expect(router.replace).not.toHaveBeenCalled();
    await u.click(submit);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/?account=closed"));
    expect(POST).toHaveBeenLastCalledWith("/api/v1/me/close", { body: { password: "mot-de-passe-actuel", code: "654321", confirmation: "FERMER MON COMPTE" } });
  });
});
