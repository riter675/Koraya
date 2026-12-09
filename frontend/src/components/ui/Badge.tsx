import { CheckCircle2, CircleDashed, Clock3, Info, TriangleAlert, XCircle } from "lucide-react";
import type { Tone } from "@/lib/formatting/status";
import { cx } from "@/lib/cx";

const TONES: Record<Tone, { cls: string; Icon: typeof Info }> = {
  success: { cls: "bg-success-soft text-success", Icon: CheckCircle2 },
  warning: { cls: "bg-warning-soft text-warning", Icon: TriangleAlert },
  danger: { cls: "bg-danger-soft text-danger", Icon: XCircle },
  info: { cls: "bg-info-soft text-info", Icon: Info },
  pending: { cls: "bg-pending-soft text-pending", Icon: Clock3 },
  neutral: { cls: "bg-neutral-soft text-neutral", Icon: CircleDashed },
};

/** Status label with an icon and text: colour is never the only carrier of meaning (WCAG 1.4.1). */
export function Badge({ tone, children, icon = true, className }: { tone: Tone; children: React.ReactNode; icon?: boolean; className?: string }) {
  const { cls, Icon } = TONES[tone];
  return (
    <span className={cx("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap", cls, className)}>
      {icon ? <Icon aria-hidden className="size-3.5" /> : null}
      {children}
    </span>
  );
}

