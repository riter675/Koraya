/**
 * The control that opened a dialog. Safari does not focus a button when it is tapped, so document.activeElement is the
 * body there; the last control tapped is remembered to give the focus back to it (VoiceOver would otherwise start again
 * from the top of the page).
 */
let tapped: HTMLElement | null = null;
if (typeof document !== "undefined") {
  document.addEventListener("click", (e) => {
    tapped = e.target instanceof Element ? e.target.closest<HTMLElement>("button, a[href], summary, [role=button]") : null;
  }, true);
}

export function currentOpener(): HTMLElement | null {
  const active = document.activeElement;
  return active instanceof HTMLElement && active !== document.body ? active : tapped;
}
