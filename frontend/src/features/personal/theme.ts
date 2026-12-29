/** Personnel theme preference, per device (plain cookie read by the layout so the first paint is right). */
export const PERSONAL_THEMES = ["auto", "light", "dark"] as const;
export type PersonalTheme = (typeof PERSONAL_THEMES)[number];
export const PERSONAL_THEME_COOKIE = "koraya-personal-theme";

export function parsePersonalTheme(value: string | undefined | null): PersonalTheme {
  return (PERSONAL_THEMES as readonly string[]).includes(value ?? "") ? (value as PersonalTheme) : "auto";
}

export function applyPersonalTheme(theme: PersonalTheme, root: HTMLElement | null) {
  if (root) root.dataset.personalTheme = theme;
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${PERSONAL_THEME_COOKIE}=${theme}; Path=/app/personnel; Max-Age=31536000; SameSite=Lax${secure}`;
}
