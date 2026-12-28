export interface SplitPart { key: string; label: string; tone: "bank" | "momo" | "cash" | "other" | "kept" | "spent" | "fees"; fraction: number }

/**
 * How a whole is shared. It draws ratios of backend figures that are written next to it, so it is hidden from
 * assistive technology; the legend names each part (a colour never stands alone).
 */
export function SplitBar({ parts, legend = true }: { parts: SplitPart[]; legend?: boolean }) {
  const drawn = parts.filter((p) => p.fraction > 0);
  if (drawn.length === 0) return null;
  const starts = drawn.map((_, i) => drawn.slice(0, i).reduce((x, p) => x + p.fraction * 1000, 0));
  return (
    <div className="ps-stack" data-gap="8" aria-hidden>
      <svg className="ps-split" viewBox="0 0 1000 12" preserveAspectRatio="none" focusable="false">
        {drawn.map((p, i) => <rect key={p.key} x={starts[i]} y={0} width={Math.max(3, p.fraction * 1000 - (i < drawn.length - 1 ? 5 : 0))} height={12} data-tone={p.tone} />)}
      </svg>
      {legend ? (
        <div className="ps-split-legend">
          {drawn.map((p) => <span key={p.key} className="ps-caption ps-split-key"><span className="ps-swatch" data-tone={p.tone} />{p.label}</span>)}
        </div>
      ) : null}
    </div>
  );
}
