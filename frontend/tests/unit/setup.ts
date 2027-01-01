import "@testing-library/jest-dom/vitest";

// jsdom hides [popover] elements like a browser but has no showPopover(): opening one shows it.
if (!("showPopover" in HTMLElement.prototype)) {
  Object.defineProperty(HTMLElement.prototype, "showPopover", { configurable: true, value(this: HTMLElement) { this.removeAttribute("popover"); } });
}
