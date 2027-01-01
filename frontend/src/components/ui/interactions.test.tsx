import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ActionMenu } from "./ActionMenu";
import { Button } from "./Button";
import { CountBadge } from "./CountBadge";
import { Switch } from "./Switch";

describe("Switch", () => {
  it("is a labelled switch, from the pointer and from the keyboard", async () => {
    const change = vi.fn();
    render(<Switch defaultChecked={false} onChange={(e) => change(e.target.checked)}>Afficher les archivés</Switch>);
    const s = screen.getByRole("switch", { name: "Afficher les archivés" });
    await userEvent.click(screen.getByText("Afficher les archivés"));
    expect(s).toBeChecked();
    s.focus();
    await userEvent.keyboard(" ");
    expect(s).not.toBeChecked();
    expect(change.mock.calls).toEqual([[true], [false]]);
  });
});

describe("ActionMenu", () => {
  const setup = () => {
    const edit = vi.fn(), archive = vi.fn(), row = vi.fn();
    render(<div onClick={row}><ActionMenu label="Actions pour Ecobank" items={[{ label: "Modifier", onSelect: edit }, { label: "Fusionner", onSelect: vi.fn(), disabled: true }, { label: "Archiver", onSelect: archive, tone: "danger" }]} /><button>Suivant</button></div>);
    return { edit, archive, row, button: screen.getByRole("button", { name: "Actions pour Ecobank" }) };
  };
  it("opens on its first action, moves with the arrows, skips what is unavailable and returns the focus", async () => {
    const { button, archive } = setup();
    button.focus();
    await userEvent.keyboard("{ArrowDown}");
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("menuitem", { name: "Modifier" })).toHaveFocus();
    await userEvent.keyboard("{ArrowDown}");
    expect(screen.getByRole("menuitem", { name: "Archiver" })).toHaveFocus();
    await userEvent.keyboard("{ArrowDown}a");
    expect(screen.getByRole("menuitem", { name: "Archiver" })).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    expect(archive).toHaveBeenCalledOnce();
    expect(screen.queryByRole("menu")).toBeNull();
    expect(button).toHaveFocus();
  });
  it("closes on Escape, on Tab and on a press elsewhere, without acting", async () => {
    const { button, edit, archive } = setup();
    await userEvent.click(button);
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(button).toHaveFocus();
    await userEvent.click(button);
    await userEvent.tab();
    expect(screen.queryByRole("menu")).toBeNull();
    expect(screen.getByRole("button", { name: "Suivant" })).toHaveFocus();
    await userEvent.click(button);
    await userEvent.click(document.body);
    expect(screen.queryByRole("menu")).toBeNull();
    expect(edit).not.toHaveBeenCalled();
    expect(archive).not.toHaveBeenCalled();
  });
  it("does nothing for an unavailable action", async () => {
    const { button } = setup();
    await userEvent.click(button);
    await userEvent.click(screen.getByRole("menuitem", { name: "Fusionner" }));
    expect(screen.getByRole("menu")).toBeInTheDocument();
  });
});

describe("CountBadge and a busy button", () => {
  it("draws nothing without something waiting, and leaves the words to the control", () => {
    const { container, rerender } = render(<CountBadge count={0}><i /></CountBadge>);
    expect(container.querySelector(".k-count")).toBeNull();
    rerender(<CountBadge count={120}><i /></CountBadge>);
    expect(container.querySelector(".k-count")).toHaveTextContent("99+");
    expect(container.querySelector(".k-count")).toHaveAttribute("aria-hidden", "true");
  });
  it("keeps its label while the request runs", () => {
    render(<Button loading>Enregistrer</Button>);
    expect(screen.getByRole("button", { name: "Enregistrer" })).toHaveAttribute("aria-busy", "true");
  });
});
