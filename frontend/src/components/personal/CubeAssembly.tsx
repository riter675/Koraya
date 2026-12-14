import { CUBE_FACES, CUBE_VIEWBOX, faceFill, pointsAttr, type CubeTheme } from "@/components/brand/cube-geometry";

/**
 * The KORAYA cube assembling (motion.md: 620 ms × 3 modules, 90 ms stagger, spring). Built from the brand geometry,
 * never redrawn by hand. Under reduced motion it simply appears assembled (120 ms fade). Decorative: the sentence next
 * to it says what happened.
 */
export function CubeAssembly({ theme = "color", size = 168 }: { theme?: CubeTheme; size?: number }) {
  const width = (size * CUBE_VIEWBOX.width) / CUBE_VIEWBOX.height;
  const modules = [0, 1, 2].map((m) => CUBE_FACES.filter((f) => f.module === m));
  // Painter's order of the geometry is kept: modules are drawn in the order their first face appears.
  const order = [...new Set(CUBE_FACES.map((f) => f.module))];
  return (
    <svg viewBox={`0 0 ${CUBE_VIEWBOX.width} ${CUBE_VIEWBOX.height}`} width={width} height={size} aria-hidden focusable="false" className="ps-cube">
      {order.map((m) => (
        <g key={m} className="ps-cube-module" data-module={m}>
          {modules[m]!.map((f, i) => {
            const { fill, opacity } = faceFill(f, theme);
            return <polygon key={i} points={pointsAttr(f)} fill={fill} fillOpacity={opacity} />;
          })}
        </g>
      ))}
    </svg>
  );
}
