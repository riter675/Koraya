import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ConfirmDialog } from "./ConfirmDialog";
import { Disclosure } from "./Disclosure";
import { Filters } from "./Filters";
import { RecoveryCodes } from "./RecoveryCodes";
import { SearchForm } from "./SearchForm";
import { failureText } from "@/components/finance/ImportProgress";
import { Provenance } from "@/components/finance/Provenance";
import { focusInvalid } from "@/lib/focusInvalid";

const clipboard = (writeText: () => Promise<void>) => Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });

describe("shared controls of the UX pass", () => {
  beforeEach(() => {
    // jsdom has no modal dialogs.
    HTMLDialogElement.prototype.showModal = function () { this.open = true; };
    HTMLDialogElement.prototype.close = function () { this.open = false; };
  });

  it("says how many filters are active and offers the reset only then", () => {
    const reset = vi.fn();
    const { rerender } = render(<Filters active={0} onReset={reset}><p>champs</p></Filters>);
    expect(screen.queryByRole("button", { name: "Effacer les filtres" })).toBeNull();
    rerender(<Filters active={2} onReset={reset}><p>champs</p></Filters>);
    const toggle = screen.getByRole("button", { name: "Filtres (2)" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Effacer les filtres" }));
    expect(reset).toHaveBeenCalledOnce();
  });

  it("searches from its visible button, and emptying the field brings the whole list back", () => {
    const search = vi.fn();
    render(<SearchForm value="taxi" onSearch={search} placeholder="Libellé" />);
    fireEvent.change(screen.getByLabelText("Rechercher"), { target: { value: " loyer " } });
    fireEvent.click(screen.getByRole("button", { name: "Lancer la recherche" }));
    expect(search).toHaveBeenLastCalledWith("loyer");
    fireEvent.change(screen.getByLabelText("Rechercher"), { target: { value: "" } });
    expect(search).toHaveBeenLastCalledWith("");
  });

  it("keeps optional fields mounted when folded, and never hides one in error", () => {
    const { rerender } = render(<Disclosure title="Facultatif"><input aria-label="RCCM" defaultValue="TG-1" /></Disclosure>);
    const toggle = screen.getByRole("button", { name: "Facultatif" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect((screen.getByLabelText("RCCM") as HTMLInputElement).value).toBe("TG-1");
    rerender(<Disclosure title="Facultatif" forceOpen><input aria-label="RCCM" defaultValue="TG-1" /></Disclosure>);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
  });

  it("tells whether recovery codes were copied, and says so when the clipboard refuses", async () => {
    clipboard(() => Promise.reject(new Error("denied")));
    render(<RecoveryCodes codes={["AAAA-1111"]} />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Copier les codes" })); });
    expect(screen.getByText(/Copie impossible/)).toBeTruthy();
    expect(screen.queryByText("Codes copiés")).toBeNull();
    clipboard(() => Promise.resolve());
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Copier les codes" })); });
    expect(screen.getByRole("button", { name: "Codes copiés" })).toBeTruthy();
  });

  it("keeps a refused action in its dialog, and can name the way out otherwise", async () => {
    const close = vi.fn();
    render(<ConfirmDialog open onClose={close} title="Annuler cette dépense ?" confirmLabel="Annuler la dépense" dismissLabel="Garder la dépense" onConfirm={() => Promise.reject(new Error("x"))}>texte</ConfirmDialog>);
    expect(screen.queryByRole("button", { name: "Annuler" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Annuler la dépense" }));
    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
    expect(close).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Garder la dépense" }));
    expect(close).toHaveBeenCalledOnce();
  });

  it("writes the provenance of a figure in words", () => {
    render(<><Provenance kind="imported" /><Provenance kind="declared" /><Provenance kind="estimated" /></>);
    for (const word of ["Importé", "Déclaré", "Estimé"]) expect(screen.getByText(word)).toBeTruthy();
  });

  it("never shows a technical class name as the reason of a failed import, and keeps the backend's own reasons", () => {
    expect(failureText("Processing error (NullPointerException)")).not.toMatch(/NullPointer|Processing/);
    expect(failureText("Colonnes absentes : Montant")).toBe("Colonnes absentes : Montant");
  });

  it("brings the person to the first field to correct", async () => {
    render(<form data-testid="f"><input aria-label="bon" /><input aria-label="faux" aria-invalid="true" /></form>);
    focusInvalid(screen.getByTestId("f"));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText("faux")));
  });
});
