import { PHOTOS, type PhotoName } from "@/components/personal/Photo";

/**
 * Photograph of the public site and the authentication pages, pre-encoded in AVIF and WebP (public/photos, credits in
 * CREDITS.md). Width and height are explicit and the frame fixes the ratio, so loading never shifts the layout. No
 * figure or text is ever laid directly on it: interface excerpts that cross its edge keep their own opaque panel. The
 * opening of the homepage has its own component (features/site/HeroPhoto), the only one that carries a title.
 */
export function SitePhoto({ name, sizes, className = "", priority = false, decorative = false }: {
  name: PhotoName; sizes: string; className?: string; priority?: boolean; decorative?: boolean;
}) {
  const p = PHOTOS[name];
  const set = (ext: string) => p.widths.map((w) => `/photos/${name}-${w}.${ext} ${w}w`).join(", ");
  return (
    <picture className="contents [&>source]:hidden">
      <source type="image/avif" srcSet={set("avif")} sizes={sizes} />
      <source type="image/webp" srcSet={set("webp")} sizes={sizes} />
      <img src={`/photos/${name}-800.webp`} width={p.w} height={p.h} alt={decorative ? "" : p.alt} loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : undefined} decoding="async" className={`object-cover ${className}`} />
    </picture>
  );
}
