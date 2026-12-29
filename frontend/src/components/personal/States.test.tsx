import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/errors/api-error";
import { ErrorBanner, Loading, OfflineBanner, SLOW_AFTER_MS, Skeleton } from "./States";

const setOnline = (online: boolean) => {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(online);
  act(() => { window.dispatchEvent(new Event(online ? "online" : "offline")); });
};

afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

describe("Personnel states (P3.6)", () => {
  it("says what is loading once it takes more than 3 s, and not before", () => {
    vi.useFakeTimers();
    render(<Loading what="de vos comptes"><Skeleton shape="block" /></Loading>);
    expect(screen.getByRole("status")).toHaveTextContent("");
    act(() => { vi.advanceTimersByTime(SLOW_AFTER_MS - 1); });
    expect(screen.getByRole("status")).toHaveTextContent("");
    act(() => { vi.advanceTimersByTime(1); });
    expect(screen.getByRole("status")).toHaveTextContent("Chargement de vos comptes… La connexion est lente, rien n'est perdu.");
  });

  it("shows the offline banner while the device is offline, and removes it when the network is back", () => {
    render(<OfflineBanner />);
    expect(screen.queryByText("Hors ligne.")).not.toBeInTheDocument();
    setOnline(false);
    expect(screen.getByRole("status")).toHaveTextContent(/Hors ligne\..*dernière connexion.*Rien ne peut être enregistré/u);
    setOnline(true);
    expect(screen.queryByText("Hors ligne.")).not.toBeInTheDocument();
  });

  it("names a version conflict and says the entry is kept", () => {
    render(<ErrorBanner error={new ApiError(409, { code: "CONCURRENT_MODIFICATION" })} />);
    expect(screen.getByRole("alert")).toHaveTextContent(/Cette opération a changé ailleurs\..*Rien n'a été enregistré et votre saisie est gardée/u);
  });

  it("gives the backend's reason for a known 400 refusal (wrong password), a generic line for an unknown one", () => {
    const { rerender } = render(<ErrorBanner error={new ApiError(400, { code: "INVALID_CREDENTIALS" })} />);
    expect(screen.getByRole("alert")).toHaveTextContent(/Identifiants incorrects/u);
    rerender(<ErrorBanner error={new ApiError(400, { code: "SOMETHING_NEW" })} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Une erreur est survenue.");
  });

  it("says nothing was saved when the server cannot be reached", () => {
    render(<ErrorBanner error={new ApiError(0, null)} />);
    expect(screen.getByRole("alert")).toHaveTextContent(/Pas de connexion au serveur\..*Rien n'a été enregistré en double/u);
  });
});
