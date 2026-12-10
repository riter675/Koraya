/**
 * Runtime configuration. The API address comes from EXPO_PUBLIC_API_URL (public by design: it is compiled into the
 * app). Release builds refuse anything but HTTPS, so tokens never travel in clear text.
 */
function resolveApiUrl(): string {
  const url = (process.env.EXPO_PUBLIC_API_URL ?? (__DEV__ ? "http://localhost:8080" : "")).replace(/\/+$/, "");
  if (!url) throw new Error("EXPO_PUBLIC_API_URL is not set for this build");
  if (!__DEV__ && !url.startsWith("https://")) throw new Error("Release builds must use an HTTPS API address");
  return url;
}

/**
 * The KORAYA web space, opened for what the app leaves to the web (sign-up, organizations, security, imports).
 * Defaults to the API host, which serves the web too behind the edge proxy; in development the web runs on :3000.
 */
function resolveWebUrl(apiUrl: string): string {
  const url = (process.env.EXPO_PUBLIC_WEB_URL ?? (__DEV__ && !process.env.EXPO_PUBLIC_API_URL ? "http://localhost:3000" : apiUrl)).replace(/\/+$/, "");
  if (!__DEV__ && !url.startsWith("https://")) throw new Error("Release builds must use an HTTPS web address");
  return url;
}

const apiUrl = resolveApiUrl();

export const config = {
  apiUrl,
  webUrl: resolveWebUrl(apiUrl),
  /** Background time after which a biometric unlock is asked again. */
  relockAfterMs: 5 * 60_000,
  /** Refresh the access token this long before it expires. */
  refreshMarginMs: 30_000,
} as const;
