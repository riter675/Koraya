import { forwardRef, type ButtonHTMLAttributes } from "react";
import { Loader2 } from "lucide-react";
import { cx } from "@/lib/cx";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "onDark";
type Size = "sm" | "md" | "lg";

const VARIANTS: Record<Variant, string> = {
  // Forest carries every primary action; the champagne hairline on hover is the only gold on light grounds.
  primary: "bg-forest text-on-forest border border-forest shadow-[inset_0_1px_0_rgb(255_255_255/0.08)] hover:bg-forest-hover hover:shadow-[inset_0_-2px_0_var(--color-gold)]",
  secondary: "bg-surface text-navy border border-field hover:border-navy hover:bg-ivory/60",
  ghost: "bg-transparent text-navy border border-transparent hover:bg-navy/5",
  danger: "bg-surface text-danger border border-danger/60 hover:bg-danger-soft",
  onDark: "bg-[#f1ebdd] text-[#0b1720] border border-[#f1ebdd] hover:bg-white",
};
const SIZES: Record<Size, string> = { sm: "h-8 px-3 text-sm gap-1.5", md: "h-10 px-4 text-sm gap-2", lg: "h-12 px-6 text-[0.9375rem] gap-2.5" };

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
        "inline-flex items-center justify-center rounded-sm font-semibold whitespace-nowrap",
        "transition-[background-color,border-color,box-shadow,transform] duration-[var(--duration-micro)] ease-[var(--ease-architect)] active:translate-y-px",
        "disabled:cursor-not-allowed disabled:opacity-55 disabled:active:translate-y-0",
        VARIANTS[variant], SIZES[size], className,
      )}
      {...rest}
    >
      {loading ? <Loader2 aria-hidden className="size-4 animate-spin" /> : null}
      {children}
    </button>
  );
});
