import { forwardRef, type ButtonHTMLAttributes } from "react";
import { Loader2 } from "lucide-react";
import { cx } from "@/lib/cx";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "onDark";
type Size = "sm" | "md";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-electric-ink text-white hover:bg-electric-ink-hover border border-electric-ink",
  secondary: "bg-white text-navy border border-field hover:border-navy hover:bg-ice",
  ghost: "bg-transparent text-navy border border-transparent hover:bg-navy/5",
  danger: "bg-white text-danger border border-danger/60 hover:bg-danger-soft",
  onDark: "bg-white text-navy border border-white hover:bg-ice",
};
const SIZES: Record<Size, string> = { sm: "h-8 px-3 text-sm gap-1.5", md: "h-10 px-4 text-sm gap-2" };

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
        "inline-flex items-center justify-center rounded-sm font-medium whitespace-nowrap",
        "transition-colors duration-[var(--duration-micro)] ease-[var(--ease-architect)]",
        "disabled:cursor-not-allowed disabled:opacity-55",
        VARIANTS[variant], SIZES[size], className,
      )}
      {...rest}
    >
      {loading ? <Loader2 aria-hidden className="size-4 animate-spin" /> : null}
      {children}
    </button>
  );
});
