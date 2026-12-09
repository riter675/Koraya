// End-to-end check of the BFF against the real local backend (docker compose stack + Mailpit).
// Synthetic data only. Usage: node tests/integration/bff-smoke.mjs [baseUrl]
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";

const BASE = process.argv[2] ?? "http://localhost:3000";
// Same sealing as src/lib/server/seal.ts, keyed from .env.local, to simulate an access token about to expire.
const SECRET = /KORAYA_SESSION_SECRET=(.+)/.exec(readFileSync(new URL("../../.env.local", import.meta.url), "utf8"))?.[1]?.trim();
const KEY = SECRET ? Buffer.from(SECRET, "base64").subarray(0, 32) : null;
function unsealCookie(t) {
  const [, iv, body, tag] = t.split(".");
  const d = createDecipheriv("aes-256-gcm", KEY, Buffer.from(iv, "base64url"));
  d.setAuthTag(Buffer.from(tag, "base64url"));
  return JSON.parse(Buffer.concat([d.update(Buffer.from(body, "base64url")), d.final()]).toString("utf8"));
}
function sealCookie(v) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", KEY, iv);
  const body = Buffer.concat([c.update(JSON.stringify(v), "utf8"), c.final()]);
  return ["v1", iv.toString("base64url"), body.toString("base64url"), c.getAuthTag().toString("base64url")].join(".");
}
const MAILPIT = process.env.MAILPIT_URL ?? "http://127.0.0.1:8025";
let jar = new Map();
const results = [];

function cookieHeader() { return [...jar].map(([k, v]) => `${k}=${v}`).join("; "); }
function store(res) {
  for (const c of res.headers.getSetCookie()) {
    const [pair, ...attrs] = c.split(";");
    const [k, ...v] = pair.split("=");
    const val = v.join("=");
    const expired = attrs.some((a) => /max-age=0/i.test(a)) || val === "";
    if (expired) jar.delete(k.trim()); else jar.set(k.trim(), val);
  }
}
async function call(method, path, body, { csrf = true, origin = BASE, raw = false } = {}) {
  const headers = { cookie: cookieHeader() };
  if (body !== undefined) headers["content-type"] = "application/json";
  if (csrf && method !== "GET") headers["x-koraya-csrf"] = "1";
  if (origin && method !== "GET") headers.origin = origin;
  const res = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), redirect: "manual" });
  store(res);
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: res.status, json, text, headers: res.headers, raw };
}
function check(name, cond, detail = "") {
  results.push({ name, ok: Boolean(cond) });
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${cond ? "" : `  ${detail}`}`);
}
async function mailToken(email, path) {
  for (let i = 0; i < 20; i++) {
    // Mailpit turns "+suffix" into a tag, so search does not match plus-addresses: filter the recent list instead.
    const list = await (await fetch(`${MAILPIT}/api/v1/messages?limit=50`)).json();
    for (const m of (list.messages ?? []).filter((x) => x.To?.some((t) => t.Address === email))) {
      const msg = await (await fetch(`${MAILPIT}/api/v1/message/${m.ID}`)).json();
      const match = new RegExp(`${path}[?]token=([A-Za-z0-9_-]+)`).exec(msg.Text ?? "");
      if (match) return match[1];
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  return null;
}

const email = `smoke+${Date.now()}@example.test`;
// Generated per run: synthetic, and no secret-shaped literal in the repository.
const password = `Smoke-${randomBytes(9).toString("base64url")}-Ledger`;

let r = await call("GET", "/bff/auth/session");
check("anonymous session reports unauthenticated", r.status === 200 && r.json?.authenticated === false, r.text);

r = await call("POST", "/bff/api/v1/auth/register", { email, password, firstName: "Ama", lastName: "Test" });
check("register through public proxy route", r.status === 202, `${r.status} ${r.text}`);

r = await call("POST", "/bff/api/v1/auth/register", { email, password, firstName: "A", lastName: "B" }, { csrf: false });
check("mutation without CSRF header is refused", r.status === 403 && r.json?.code === "CSRF_REJECTED", `${r.status} ${r.text}`);

r = await call("POST", "/bff/api/v1/auth/register", { email, password, firstName: "A", lastName: "B" }, { origin: "https://evil.example" });
check("mutation from a foreign Origin is refused", r.status === 403 && r.json?.code === "CSRF_REJECTED", `${r.status} ${r.text}`);

r = await call("POST", "/bff/auth/login", { email, password });
check("login before verification gives EMAIL_NOT_VERIFIED", r.status === 403 && r.json?.code === "EMAIL_NOT_VERIFIED", `${r.status} ${r.text}`);

const token = await mailToken(email, "/verify-email");
check("verification email captured by Mailpit", token, "no token");
r = await call("POST", "/bff/api/v1/auth/email/verify", { token });
check("email verification through proxy", r.status === 200, `${r.status} ${r.text}`);

r = await call("POST", "/bff/api/v1/auth/login", { email, password });
check("token-issuing login is not reachable through the generic proxy", r.status === 404 && r.json?.code === "ROUTE_NOT_PROXIED", `${r.status}`);

r = await call("POST", "/bff/auth/login", { email, password: "wrong-password-123" });
check("wrong password gives INVALID_CREDENTIALS with traceId", r.status === 401 && r.json?.code === "INVALID_CREDENTIALS" && r.json?.traceId, `${r.status} ${r.text}`);

r = await call("POST", "/bff/auth/login", { email, password });
const sessionCookie = [...jar.keys()].find((k) => k.includes("koraya-session"));
check("login succeeds and sets the session cookie", r.status === 200 && r.json?.status === "AUTHENTICATED" && sessionCookie, `${r.status} ${r.text}`);
check("login response carries no token", !/accessToken|refreshToken|"token"/i.test(r.text), r.text);
const setCookie = r.headers.get("set-cookie") ?? "";
check("session cookie is HttpOnly and SameSite", /HttpOnly/i.test(setCookie) && /SameSite=lax/i.test(setCookie), setCookie.replace(/=[^;]+/, "=<redacted>"));

r = await call("GET", "/bff/auth/session");
check("session returns the profile", r.json?.authenticated === true && r.json?.user?.email === email, r.text);

r = await call("GET", "/bff/api/v1/me");
check("proxied GET /me works with the sealed cookie", r.status === 200 && r.json?.email === email, `${r.status}`);
check("proxy relays X-Request-Id", Boolean(r.headers.get("x-request-id")));

r = await call("POST", "/bff/api/v1/organizations", { legalName: "Smoke SARL", country: "TG", defaultCurrency: "XOF" });
check("create organization", r.status === 201 && r.json?.id, `${r.status} ${r.text}`);
const orgId = r.json?.id;

r = await call("GET", `/bff/api/v1/organizations/${orgId}`);
check("organization exposes myRole OWNER and permissions", r.json?.myRole === "OWNER" && r.json?.myPermissions?.includes("RECONCILIATION_APPROVE"), r.text);
const version = r.json?.version;
check("ETag relayed for optimistic locking", r.headers.get("etag") !== null || version !== undefined);

r = await call("PATCH", `/bff/api/v1/organizations/${orgId}`, { tradeName: "Smoke" }, {});
check("PATCH without If-Match is rejected by the backend", r.status >= 400 && r.status < 500, `${r.status} ${r.text}`);

r = await call("GET", "/bff/api/v1/organizations/00000000-0000-0000-0000-000000000000");
check("unknown organization gives NOT_FOUND with traceId", r.status === 404 && r.json?.code === "NOT_FOUND" && r.json?.traceId, `${r.status} ${r.text}`);

r = await call("GET", "/bff/api/v1/../../actuator/health");
check("path traversal through the proxy is refused", r.status === 400 || r.status === 404, `${r.status}`);

if (KEY) {
  const name = [...jar.keys()].find((k) => k.includes("koraya-session"));
  const original = unsealCookie(decodeURIComponent(jar.get(name)));
  jar.set(name, encodeURIComponent(sealCookie({ ...original, accessExpiresAt: Date.now() - 1000 })));
  const snapshot = new Map(jar);
  // Six parallel requests all carrying the same expiring session: only one refresh may reach the backend.
  const parallel = await Promise.all(Array.from({ length: 6 }, async () => {
    const res = await fetch(BASE + "/bff/api/v1/me", { headers: { cookie: [...snapshot].map(([k, v]) => `${k}=${v}`).join("; ") } });
    const cookies = res.headers.getSetCookie();
    return { status: res.status, rotated: cookies.some((c) => c.includes("koraya-session=") && !/max-age=0/i.test(c)), cookie: cookies.find((c) => c.includes("koraya-session=")) };
  }));
  check("parallel requests with an expiring token all succeed", parallel.every((p) => p.status === 200), JSON.stringify(parallel.map((p) => p.status)));
  check("each response carries the rotated session", parallel.every((p) => p.rotated));
  const fresh = parallel[0].cookie.split(";")[0].split("=").slice(1).join("=");
  check("all parallel responses agree on the same new tokens",
    new Set(parallel.map((p) => unsealCookie(decodeURIComponent(p.cookie.split(";")[0].split("=").slice(1).join("="))).refreshToken)).size === 1);
  jar.set(name, fresh);
  r = await call("GET", "/bff/api/v1/me");
  check("session still valid after concurrent refresh (no replay revocation)", r.status === 200, `${r.status} ${r.text}`);
  // The old cookie replayed AFTER the result cache: still answered from the cache within 60 s.
  jar = new Map(snapshot);
  r = await call("GET", "/bff/api/v1/me");
  check("a late request with the pre-refresh cookie is served from the refresh cache", r.status === 200, `${r.status} ${r.text}`);
  jar.set(name, fresh);
}

r = await call("POST", "/bff/auth/logout");
check("logout clears the cookie", r.status === 204 && ![...jar.keys()].some((k) => k.includes("koraya-session")), `${r.status}`);

r = await call("GET", "/bff/api/v1/me");
check("after logout the proxy answers SESSION_EXPIRED", r.status === 401 && r.json?.code === "SESSION_EXPIRED", `${r.status} ${r.text}`);

const failed = results.filter((x) => !x.ok).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
