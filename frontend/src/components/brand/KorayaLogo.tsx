import { ModularCubeMark } from "./ModularCubeMark";
import type { CubeTheme } from "./cube-geometry";

interface Props {
  layout?: "horizontal" | "vertical" | "symbol";
  tone?: "light" | "dark" | "monoDark" | "monoLight";
  size?: number;
  className?: string;
  /** Show the signature under the wordmark (vertical layout, institutional use). */
  withSignature?: boolean;
}

const THEME: Record<NonNullable<Props["tone"]>, CubeTheme> = { light: "color", dark: "onDark", monoDark: "monoDark", monoLight: "monoLight" };

/**
 * Logo = symbol + KORAYA wordmark set in Manrope 700 with open tracking. The wordmark is live text so it stays sharp
 * and accessible; the static SVG lockups in public/brand outline nothing and are for documents only.
 */
export function KorayaLogo({ layout = "horizontal", tone = "light", size = 28, className = "", withSignature = false }: Props) {
  const ink = tone === "light" || tone === "monoDark" ? "text-navy" : "text-white";
  if (layout === "symbol") return <ModularCubeMark theme={THEME[tone]} size={size} className={className} title="KORAYA" />;
  const vertical = layout === "vertical";
  return (
    <span className={`inline-flex ${vertical ? "flex-col items-center gap-3" : "items-center gap-2.5"} ${className}`}>
      <ModularCubeMark theme={THEME[tone]} size={vertical ? size * 1.8 : size} />
      <span className={`flex flex-col ${vertical ? "items-center" : ""}`}>
        <span
          className={`font-display font-bold ${ink} leading-none`}
          style={{ fontSize: size * 0.62, letterSpacing: "0.22em", marginRight: "-0.22em" }}
        >
          KORAYA
        </span>
        {withSignature ? (
          <span className={`mt-2 font-statement text-[0.7rem] tracking-[0.08em] ${tone === "light" ? "text-muted" : "text-mist"}`}>
            Finance. Connected. Controlled.
          </span>
        ) : null}
      </span>
    </span>
  );
}
