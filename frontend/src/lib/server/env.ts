import "server-only";

/** Server-side configuration. Validated once; never imported by client code (server-only guard). */
export interface ServerEnv {
  apiUrl: string;
  sessionKey: Buffer;
  publicOrigin: string;
  trustProxy: boolean;
  secureCookies: boolean;
}

let cached: ServerEnv | undefined;

export function serverEnv(): ServerEnv {
  if (cached) return cached;
  const apiUrl = (process.env.KORAYA_API_URL ?? "http://localhost:8080").replace(/\/+$/, "");
  const secret = process.env.KORAYA_SESSION_SECRET ?? "";
  const key = Buffer.from(secret, "base64");
  if (key.length < 32) {
    throw new Error("KORAYA_SESSION_SECRET must be at least 32 random bytes, base64-encoded");
  }
  const publicOrigin = (process.env.KORAYA_PUBLIC_ORIGIN ?? "http://localhost:3000").replace(/\/+$/, "");
  cached = {
    apiUrl,
    sessionKey: key.subarray(0, 32),
    publicOrigin,
    trustProxy: process.env.KORAYA_TRUST_PROXY === "true",
    secureCookies: publicOrigin.startsWith("https://"),
  };
  return cached;
}
