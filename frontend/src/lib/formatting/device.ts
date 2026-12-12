/**
 * "Chrome sur Windows" instead of a raw user agent. Best effort: the full string stays available as a tooltip,
 * and anything unrecognised is described plainly rather than guessed.
 */
export function describeDevice(userAgent?: string | null): string {
  if (!userAgent) return "Appareil inconnu";
  const ua = userAgent;
  if (/okhttp|Expo|KORAYA/i.test(ua) && !/Mozilla/.test(ua)) return "Application mobile KORAYA";
  if (/^(node|curl|python|Go-http|axios|Java)/i.test(ua)) return "Script ou outil connecté";
  const browser = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Firefox\//.test(ua) ? "Firefox"
    : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : null;
  const os = /Windows/.test(ua) ? "Windows" : /Android/.test(ua) ? "Android" : /iPhone|iPad|iOS/.test(ua) ? "iPhone ou iPad"
    : /Mac OS X|Macintosh/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : null;
  if (browser && os) return `${browser} sur ${os}`;
  return browser ?? (os ? `Navigateur sur ${os}` : "Appareil non reconnu");
}
