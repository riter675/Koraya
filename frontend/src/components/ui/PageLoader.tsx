import { ModularCubeMark } from "@/components/brand/ModularCubeMark";

/**
 * Full-page wait (route change, workspace opening): the KORAYA cube assembles face by face above a short
 * indeterminate rule. Announced once to assistive technologies; the motion stops under prefers-reduced-motion.
 */
export function PageLoader({ label = "Chargement…" }: { label?: string }) {
  return (
    <div role="status" aria-live="polite" className="flex min-h-[60dvh] flex-col items-center justify-center gap-5 px-6">
      <ModularCubeMark size={44} className="k-cube-build" />
      <span aria-hidden className="relative h-0.5 w-28 overflow-hidden rounded-full bg-line">
        <span className="absolute inset-y-0 w-1/3 animate-[k-indeterminate_1.4s_var(--ease-architect)_infinite] rounded-full bg-forest" />
      </span>
      <p className="text-sm text-muted">{label}</p>
    </div>
  );
}
