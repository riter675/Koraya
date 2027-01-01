/** After a refused submission: brings the person to the first field to correct, once React has drawn the errors. */
export function focusInvalid(form: HTMLElement): void {
  requestAnimationFrame(() => form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
}
