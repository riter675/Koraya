import { ModularCubeMark } from "./ModularCubeMark";
import type { CubeTheme } from "./cube-geometry";

interface Props {
  layout?: "horizontal" | "vertical" | "symbol";
  /** "shell": on the navigation ground, whose lightness depends on the theme (themes.css). */
  tone?: "light" | "dark" | "monoDark" | "monoLight" | "shell";
  size?: number;
  className?: string;
  /** Show the signature under the wordmark (vertical layout, institutional use). */
  withSignature?: boolean;
}

const THEME: Record<NonNullable<Props["tone"]>, CubeTheme> = { light: "color", dark: "onDark", monoDark: "monoDark", monoLight: "monoLight", shell: "color" };

/**
 * Logo = symbol + KORAYA wordmark set in the interface face (DM Sans) 700. The wordmark is live text so it stays sharp
 * and accessible; the static SVG lockups in public/brand outline nothing and are for documents only.
 */
export function KorayaLogo({ layout = "horizontal", tone = "light", size = 28, className = "", withSignature = false }: Props) {
  const ink = tone === "shell" ? "text-shell-ink" : tone === "light" || tone === "monoDark" ? "text-navy" : "text-white";
  if (layout === "symbol") return <ModularCubeMark theme={THEME[tone]} size={size} className={className} title="KORAYA" />;
  const vertical = layout === "vertical";
  return (
    <span className={`inline-flex ${vertical ? "flex-col items-center gap-3" : "items-center gap-2.5"} ${className}`}>
      {tone === "shell" ? (
        <>
          <ModularCubeMark theme="onDark" size={size} className="k-mark-on-dark" />
          <ModularCubeMark theme="color" size={size} className="k-mark-on-light" />
        </>
      ) : <ModularCubeMark theme={THEME[tone]} size={vertical ? size * 1.8 : size} />}
      <span className={`flex flex-col ${vertical ? "items-center" : ""}`}>
        <span
          className={`font-sans font-bold ${ink} leading-none`}
          style={{ fontSize: size * 0.64, letterSpacing: "0.01em" }}
        >
          KORAYA
        </span>
        {withSignature ? (
          <span className={`mt-2 font-display text-[0.8rem] ${tone === "light" ? "text-muted" : "text-mist"}`}>
            Finance conçue pour vos ambitions.
          </span>
        ) : null}
      </span>
    </span>
  );
}
