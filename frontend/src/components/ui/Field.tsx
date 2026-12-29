import { Eye, EyeOff, CircleAlert } from "lucide-react";
import { forwardRef, useId, useState, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { cx } from "@/lib/cx";

// 16 px on phones and tablets: Safari on iPhone zooms the page into any focused field whose text is smaller.
const CONTROL =
  "w-full min-w-0 rounded-sm border border-field bg-surface px-3.5 text-base text-ink lg:text-sm placeholder:text-muted/80 " +
  "transition-[border-color,box-shadow] duration-[var(--duration-micro)] hover:border-ink/60 " +
  "focus:border-focus focus:shadow-[0_0_0_4px_var(--color-focus-halo)] focus:outline-none " +
  "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus " +
  "aria-[invalid=true]:border-danger aria-[invalid=true]:focus:shadow-[0_0_0_4px_var(--color-danger-halo)] " +
  "disabled:cursor-not-allowed disabled:bg-canvas disabled:text-muted";

interface FieldShellProps {
  label: string;
  hint?: ReactNode;
  error?: string;
  required?: boolean;
  children: (ids: { id: string; describedBy?: string; invalid: boolean }) => ReactNode;
  className?: string;
}

/** Label, control, hint and error wired together (WCAG 1.3.1, 3.3.1, 3.3.2). */
export function FieldShell({ label, hint, error, required, children, className }: FieldShellProps) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errId = error ? `${id}-err` : undefined;
  const describedBy = [hintId, errId].filter(Boolean).join(" ") || undefined;
  return (
    <div className={cx("flex flex-col gap-1.5", className)}>
      <label htmlFor={id} className="text-[0.8125rem] font-semibold text-ink">
        {label}
        {required ? <span aria-hidden className="text-danger"> *</span> : null}
        {required ? <span className="sr-only"> (obligatoire)</span> : null}
      </label>
      {children({ id, describedBy, invalid: Boolean(error) })}
      {hint ? <p id={hintId} className="text-xs text-muted">{hint}</p> : null}
      {error ? <p id={errId} className="flex items-start gap-1.5 text-xs font-medium text-danger"><CircleAlert aria-hidden className="mt-px size-3.5 shrink-0" />{error}</p> : null}
    </div>
  );
}

type InputProps = InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: ReactNode; error?: string; mono?: boolean };

export const TextField = forwardRef<HTMLInputElement, InputProps>(function TextField(
  { label, hint, error, required, className, mono, ...rest }, ref,
) {
  return (
    <FieldShell label={label} hint={hint} error={error} required={required} className={className}>
      {({ id, describedBy, invalid }) => (
        <input ref={ref} id={id} aria-describedby={describedBy} aria-invalid={invalid || undefined} required={required}
          className={cx(CONTROL, "h-11", mono && "font-mono")} {...rest} />
      )}
    </FieldShell>
  );
});

type PasswordProps = Omit<InputProps, "type" | "mono">;

/**
 * Password input with a show/hide toggle. Only the input's type changes; value, name, ref and validation are those
 * of a plain password input. The toggle is a real button outside the form submission (type="button").
 */
export const PasswordField = forwardRef<HTMLInputElement, PasswordProps>(function PasswordField(
  { label, hint, error, required, className, ...rest }, ref,
) {
  const [shown, setShown] = useState(false);
  return (
    <FieldShell label={label} hint={hint} error={error} required={required} className={className}>
      {({ id, describedBy, invalid }) => (
        <div className="relative">
          <input ref={ref} id={id} type={shown ? "text" : "password"} aria-describedby={describedBy} aria-invalid={invalid || undefined}
            required={required} autoCapitalize="none" autoCorrect="off" spellCheck={false} className={cx(CONTROL, "h-11 pr-12")} {...rest} />
          <button type="button" onClick={() => setShown((v) => !v)} aria-pressed={shown} aria-controls={id}
            aria-label={shown ? "Masquer la saisie" : "Afficher la saisie"}
            className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-sm text-muted hover:text-navy">
            {shown ? <EyeOff aria-hidden className="size-[18px]" /> : <Eye aria-hidden className="size-[18px]" />}
          </button>
        </div>
      )}
    </FieldShell>
  );
});

type SelectProps = SelectHTMLAttributes<HTMLSelectElement> & { label: string; hint?: ReactNode; error?: string };

export const SelectField = forwardRef<HTMLSelectElement, SelectProps>(function SelectField(
  { label, hint, error, required, className, children, ...rest }, ref,
) {
  return (
    <FieldShell label={label} hint={hint} error={error} required={required} className={className}>
      {({ id, describedBy, invalid }) => (
        <select ref={ref} id={id} aria-describedby={describedBy} aria-invalid={invalid || undefined} required={required}
          className={cx(CONTROL, "k-select h-11")} {...rest}>
          {children}
        </select>
      )}
    </FieldShell>
  );
});

type AreaProps = TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string; hint?: ReactNode; error?: string };

export const TextAreaField = forwardRef<HTMLTextAreaElement, AreaProps>(function TextAreaField(
  { label, hint, error, required, className, ...rest }, ref,
) {
  return (
    <FieldShell label={label} hint={hint} error={error} required={required} className={className}>
      {({ id, describedBy, invalid }) => (
        <textarea ref={ref} id={id} aria-describedby={describedBy} aria-invalid={invalid || undefined} required={required}
          className={cx(CONTROL, "min-h-20 py-2")} {...rest} />
      )}
    </FieldShell>
  );
});
