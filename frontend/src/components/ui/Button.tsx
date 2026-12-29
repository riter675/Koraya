import { forwardRef, type ButtonHTMLAttributes } from "react";
import { cx } from "@/lib/cx";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "onDark";
type Size = "sm" | "md" | "lg";

const VARIANTS: Record<Variant, string> = {
  // The primary action is the roundest shape on a page; the others stay a step squarer.
  primary: "rounded-action bg-forest text-on-forest border border-forest shadow-action hover:bg-forest-hover hover:border-forest-hover",
  secondary: "rounded-second bg-surface text-navy border border-field hover:border-navy hover:bg-canvas",
  ghost: "rounded-second bg-transparent text-navy border border-transparent hover:bg-navy/5",
  danger: "rounded-second bg-surface text-danger border border-danger/60 hover:bg-danger-soft",
  onDark: "rounded-action bg-hero-accent text-[#103f35] border border-hero-accent hover:bg-white",
};
const SIZES: Record<Size, string> = { sm: "min-h-11 px-3.5 lg:min-h-9 text-sm gap-1.5", md: "min-h-11 px-5 text-sm gap-2", lg: "min-h-12 px-7 text-[0.9375rem] gap-2.5" };

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "primary", size = "md", loading = false, disabled, className, children, type = "button", ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cx(
        "inline-flex items-center justify-center font-semibold whitespace-nowrap",
        "transition-[background-color,border-color,transform] duration-[var(--duration-micro)] ease-[var(--ease-architect)] active:scale-[0.98]",
        "disabled:cursor-not-allowed disabled:active:scale-100", loading ? "k-busy" : "disabled:opacity-55",
        VARIANTS[variant], SIZES[size], className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
});
