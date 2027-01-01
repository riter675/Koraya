import type { InputHTMLAttributes, ReactNode } from "react";
import { cx } from "@/lib/cx";

/**
 * On/off setting that takes effect at once: a list filter, a preference. A value sent later with a form stays a checkbox.
 * It is a native checkbox with role="switch", so the label, Space, a disabled fieldset and forms work without script; the
 * look (.k-switch in globals.css) follows the theme of the space it is in.
 */
export function Switch({ children, className, ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "role"> & { children: ReactNode }) {
  return (
    <label className={cx("k-switch-row", className)}>
      <input {...rest} type="checkbox" role="switch" className="k-switch" />
      <span>{children}</span>
    </label>
  );
}
