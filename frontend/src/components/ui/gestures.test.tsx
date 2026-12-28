import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Segmented } from "@/components/personal/Segmented";
import { HOLD_MS, HoldButton } from "./HoldButton";

const motion = (reduced: boolean) => {
  window.matchMedia = ((query: string) => ({ matches: reduced && query.includes("reduced-motion"), media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
};
const setup = () => {
  const onConfirm = vi.fn();
  render(<HoldButton onConfirm={onConfirm} dialog={{ title: "Confirmer ?", body: "Texte", confirmLabel: "Oui" }}>Maintenir pour confirmer</HoldButton>);
  return { onConfirm, button: screen.getByRole("button", { name: "Maintenir pour confirmer" }) };
};

describe("HoldButton", () => {
  beforeEach(() => {
    vi.useFakeTimers(); motion(false);
    // jsdom has no modal dialogs.
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true; };
    HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false; };
  });
  afterEach(() => vi.useRealTimers());

  it("confirms once after the whole hold", () => {
    const { onConfirm, button } = setup();
    fireEvent.pointerDown(button, { button: 0 });
    act(() => { vi.advanceTimersByTime(HOLD_MS - 1); });
    expect(onConfirm).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(1); });
    fireEvent.pointerUp(button);
    fireEvent.click(button, { detail: 1 });
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Gardez appuyé jusqu'au bout.")).toBeNull();
  });

  it("does nothing on an early release, and says how to do it", () => {
    const { onConfirm, button } = setup();
    fireEvent.pointerDown(button, { button: 0 });
    act(() => { vi.advanceTimersByTime(300); });
    fireEvent.pointerUp(button);
    fireEvent.click(button, { detail: 1 });
    act(() => { vi.advanceTimersByTime(2000); });
    expect(onConfirm).not.toHaveBeenCalled();
    expect(screen.getByRole("status").textContent).toBe("Gardez appuyé jusqu'au bout.");
  });

  it("ignores the other mouse buttons", () => {
    const { onConfirm, button } = setup();
    fireEvent.pointerDown(button, { button: 2 });
    act(() => { vi.advanceTimersByTime(2000); });
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it.each([["keyboard", false, 0], ["reduced motion", true, 1]])("opens the classic confirmation: %s", async (_n, reduced, detail) => {
    motion(reduced as boolean);
    const { onConfirm, button } = setup();
    if (reduced) { fireEvent.pointerDown(button, { button: 0 }); act(() => { vi.advanceTimersByTime(2000); }); }
    expect(onConfirm).not.toHaveBeenCalled();
    fireEvent.click(button, { detail });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Oui", hidden: true })); });
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});

describe("Segmented", () => {
  it("is a named radio group that publishes the position of its mark", () => {
    motion(false);
    const onChange = vi.fn();
    const options = [{ value: "a", label: "Dépense" }, { value: "b", label: "Entrée" }] as const;
    render(<Segmented label="Sens" value="a" options={options} onChange={onChange} />);
    const group = screen.getByRole("radiogroup", { name: "Sens" });
    expect(group.style.getPropertyValue("--ind-w")).not.toBe("");
    expect((screen.getByRole("radio", { name: "Dépense" }) as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByRole("radio", { name: "Entrée" }));
    expect(onChange).toHaveBeenCalledWith("b");
  });
});
