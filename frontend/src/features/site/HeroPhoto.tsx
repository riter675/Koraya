/**
 * Photograph of the opening: a wide frame from 1024 px, a taller one below, so that the two women stay whole on every
 * screen. The only site photograph that carries a title: `.k-site-veil` keeps that text readable, and no figure is ever
 * laid over it. Files and crops: scripts/optimize_photos.py.
 */
const set = (name: string, widths: number[], ext: string) => widths.map((w) => `/photos/${name}-${w}.${ext} ${w}w`).join(", ");
const LARGE = [1200, 1600, 2400];
const TALL = [800, 1200, 1600];
// Below 1024 px the image is drawn wider than the screen (it fills the height). The hint stays at the screen width on
// purpose: a dense phone gets the 1200 px file (135 KB) rather than the 1600 px one (205 KB).
const TALL_SIZES = "100vw";

export function HeroPhoto({ className }: { className?: string }) {
  return (
    <picture className="contents [&>source]:hidden">
      <source media="(min-width: 1024px)" type="image/avif" srcSet={set("lome-ouverture-large", LARGE, "avif")} sizes="100vw" />
      <source media="(min-width: 1024px)" type="image/webp" srcSet={set("lome-ouverture-large", LARGE, "webp")} sizes="100vw" />
      <source type="image/avif" srcSet={set("lome-ouverture-haute", TALL, "avif")} sizes={TALL_SIZES} />
      <source type="image/webp" srcSet={set("lome-ouverture-haute", TALL, "webp")} sizes={TALL_SIZES} />
      <img src="/photos/lome-ouverture-haute-800.webp" width={1600} height={1633} alt="Deux femmes en robe de pagne marchent le long d’un mur, à Lomé"
        loading="eager" fetchPriority="high" decoding="async" className={className} />
    </picture>
  );
}
