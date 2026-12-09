import { CUBE_FACES, CUBE_VIEWBOX, faceFill, pointsAttr, type CubeTheme } from "./cube-geometry";

interface Props {
  theme?: CubeTheme;
  /** Rendered height in px; width follows the symbol's proportions. */
  size?: number;
  className?: string;
  /** Decorative by default (the wordmark next to it carries the name). */
  title?: string;
}

/** The KORAYA symbol. Flat vector, no shadow, no gradient (brand guidelines §02). */
export function ModularCubeMark({ theme = "color", size = 32, className, title }: Props) {
  const width = (size * CUBE_VIEWBOX.width) / CUBE_VIEWBOX.height;
  return (
    <svg
      viewBox={`0 0 ${CUBE_VIEWBOX.width} ${CUBE_VIEWBOX.height}`}
      width={width}
      height={size}
      className={className}
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      focusable="false"
    >
      {title ? <title>{title}</title> : null}
      {CUBE_FACES.map((f, i) => {
        const { fill, opacity } = faceFill(f, theme);
        return <polygon key={i} points={pointsAttr(f)} fill={fill} fillOpacity={opacity} />;
      })}
    </svg>
  );
}
