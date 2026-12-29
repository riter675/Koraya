/** Pure helpers of the Personnel profile (P3.6). No figure is computed here: the profile shows no money. */

/** Two letters for the avatar (no photo in P1): first and last name, else the e-mail's first letter. */
export function initials(firstName?: string | null, lastName?: string | null, email?: string | null): string {
  const letter = (s?: string | null) => (s ?? "").trim().charAt(0).toLocaleUpperCase("fr");
  const both = `${letter(firstName)}${letter(lastName)}`;
  return both || letter(email) || "?";
}

/**
 * The address with its local part hidden but its first letter (a•••@exemple.tg): the profile can be seen over a
 * shoulder, and the person knows their own address. The domain stays so they can tell two accounts apart.
 */
export function maskEmail(email?: string | null): string {
  if (!email) return "";
  const at = email.lastIndexOf("@");
  if (at <= 0) return "•••";
  return `${email.charAt(0)}•••${email.slice(at)}`;
}

/** Must match the server (PrivacyController.CONFIRMATION), like the Entreprise account page. */
export const CLOSE_PHRASE = "FERMER MON COMPTE";

export const closePhraseMatches = (typed: string) => typed.trim().toUpperCase() === CLOSE_PHRASE;

/** A one-time code as the backend reads it: spaces dropped ("123 456"), as on the Entreprise account page. Dashes stay: a recovery code may hold one. */
export const normalizeCode = (raw: string) => raw.replace(/\s/g, "");
