/**
 * Interface themes. The choice is a per-device preference kept in a plain cookie (not HttpOnly: the page sets it),
 * read by the root layout so the first paint already has the right colours. Colours live in app/themes.css.
 */
export const THEMES = [
  { id: "signature", name: "Koraya Signature", mode: "light", description: "Ivoire, vert forêt et or : l'identité KORAYA." },
  { id: "nuit", name: "Koraya Nuit", mode: "dark", description: "Les couleurs de la marque sur fond nuit, pour le soir." },
  { id: "sahel", name: "Sahel", mode: "light", description: "Sable chaud et terre cuite, lumineux et doux." },
  { id: "lagune", name: "Lagune", mode: "light", description: "Tons frais d'eau et de bleu-vert, très clairs." },
  { id: "graphite", name: "Graphite", mode: "dark", description: "Sombre et neutre, sans teinte, pour les longues sessions." },
  { id: "contraste", name: "Contraste élevé", mode: "light", description: "Noir sur blanc, bordures marquées : lisibilité maximale." },
] as const;

export type ThemeId = (typeof THEMES)[number]["id"];
export const DEFAULT_THEME: ThemeId = "signature";
export const THEME_COOKIE = "koraya-theme";

export function parseTheme(value: string | undefined | null): ThemeId {
  return THEMES.some((t) => t.id === value) ? (value as ThemeId) : DEFAULT_THEME;
}

/** Applies a theme immediately and remembers it on this device for a year. */
export function applyTheme(id: ThemeId) {
  document.documentElement.dataset.theme = id;
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${THEME_COOKIE}=${id}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
}
