/**
 * Brand illustration: a sphere drawn only with meridians and parallels, five market nodes and the champagne arcs of
 * capital moving between them. Line work only (no gradient, no 3D render), so it stays quiet behind text and prints
 * cleanly. Decorative: hidden from assistive technology. The arcs drift very slowly; reduced motion stops them.
 */
const R = 190;
const C = 240;
const MERIDIANS = [1, 0.84, 0.58, 0.25];
const PARALLELS = [-65, -42, -20, 0, 20, 42, 65];

/** `above`: label centred over the node, for nodes that sit near the edge of a cropped frame. */
interface Node { x: number; y: number; code: string | null; label?: "right" | "above" }
const NODES: readonly Node[] = [
  { x: 168, y: 168, code: "XOF" },
  { x: 318, y: 132, code: "EUR", label: "above" },
  { x: 352, y: 286, code: "USD" },
  { x: 196, y: 330, code: "GHS" },
  { x: 262, y: 236, code: null },
];

/** Arc between two nodes, bowed away from the sphere's centre so flows read as routes, not chords. */
function arc(a: Node, b: Node, bow = 0.32): string {
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  const dx = mx - C;
  const dy = my - C;
  const len = Math.hypot(dx, dy) || 1;
  const dist = Math.hypot(b.x - a.x, b.y - a.y) * bow;
  return `M${a.x} ${a.y} Q${(mx + (dx / len) * dist).toFixed(1)} ${(my + (dy / len) * dist).toFixed(1)} ${b.x} ${b.y}`;
}

const FLOWS: [Node, Node, number?][] = ([[0, 1], [0, 2, 0.22], [3, 1, 0.18], [4, 2], [3, 0], [4, 1, 0.5]] as const).map(
  ([a, b, bow]) => [NODES[a]!, NODES[b]!, bow],
);

export function CapitalFlows({ className, labels = true }: { className?: string; labels?: boolean }) {
  return (
    <svg viewBox="0 0 480 480" className={className} aria-hidden focusable="false" fill="none">
      <g transform={`rotate(-16 ${C} ${C})`} stroke="var(--color-sand)" strokeWidth="0.75">
        {MERIDIANS.map((k) => (
          <ellipse key={`m${k}`} cx={C} cy={C} rx={R * k} ry={R} strokeOpacity={k === 1 ? 0.32 : 0.16} />
        ))}
        {PARALLELS.map((deg) => {
          const rad = (deg * Math.PI) / 180;
          const rx = R * Math.cos(rad);
          return <ellipse key={`p${deg}`} cx={C} cy={C + R * Math.sin(rad)} rx={rx} ry={rx * 0.16} strokeOpacity={deg === 0 ? 0.24 : 0.12} />;
        })}
      </g>
      <g stroke="var(--color-gold)" strokeLinecap="round">
        {FLOWS.map(([a, b, bow], i) => (
          <path key={i} d={arc(a, b, bow)} strokeWidth={i < 2 ? 1.4 : 1} strokeOpacity={i < 2 ? 0.9 : 0.5}
            strokeDasharray={i % 2 ? "2 6" : undefined} className={i % 2 ? "k-flow" : undefined} />
        ))}
      </g>
      {NODES.map((n, i) => (
        <g key={i}>
          <circle cx={n.x} cy={n.y} r={9} stroke="var(--color-gold)" strokeOpacity="0.35" />
          <circle cx={n.x} cy={n.y} r={3} fill="var(--color-gold)" />
          {labels && n.code ? (
            <text {...(n.label === "above" ? { x: n.x, y: n.y - 16, textAnchor: "middle" } : { x: n.x + 14, y: n.y - 10 })} fill="var(--color-mist)" fontSize="10" fontFamily="var(--font-mono)" letterSpacing="0.12em">{n.code}</text>
          ) : null}
        </g>
      ))}
    </svg>
  );
}
