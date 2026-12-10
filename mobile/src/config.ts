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

export const config = {
  apiUrl: resolveApiUrl(),
  /** Background time after which a biometric unlock is asked again. */
  relockAfterMs: 5 * 60_000,
  /** Refresh the access token this long before it expires. */
  refreshMarginMs: 30_000,
} as const;
