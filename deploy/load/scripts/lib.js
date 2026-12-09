// Shared helpers for the Koraya load tests. Synthetic data only.
import http from "k6/http";
import { check, fail, sleep } from "k6";
import { Counter } from "k6/metrics";

/** Sign-ins refused by the server's hashing gate (503 AUTH_BUSY), retried after Retry-After. */
export const authBusy = new Counter("auth_busy");

export const BASE = __ENV.BASE_URL || "http://app:8080";
export const MAILPIT = __ENV.MAILPIT_URL || "http://mailpit:8025";
const JSON_HEADERS = { "Content-Type": "application/json" };

export function post(path, body, token, extraHeaders = {}, tags = {}) {
  const headers = Object.assign({}, JSON_HEADERS, extraHeaders, token ? { Authorization: `Bearer ${token}` } : {});
  return http.post(BASE + path, body === undefined ? null : JSON.stringify(body), { headers, tags });
}

export function mustJson(res, what) {
  if (res.status < 200 || res.status >= 300) fail(`${what}: HTTP ${res.status} ${String(res.body).slice(0, 200)}`);
  return res.json();
}

export function mailToken(email, pathFragment) {
  for (let i = 0; i < 40; i++) {
    const list = http.get(`${MAILPIT}/api/v1/search?query=${encodeURIComponent("to:" + email)}&limit=20`).json();
    for (const m of list.messages || []) {
      const body = http.get(`${MAILPIT}/api/v1/message/${m.ID}`).json().Text || "";
      const match = body.match(new RegExp(pathFragment.replace("/", "\\/") + "\\?token=([A-Za-z0-9_-]+)"));
      if (match) return match[1];
    }
    sleep(0.25);
  }
  fail(`no ${pathFragment} mail for ${email}`);
}

function tokens(r) {
  // Renew one minute before expiry, as the web BFF does; expiresIn is in seconds (default lifetime 15 min).
  return { access: r.accessToken, refresh: r.refreshToken, renewAt: Date.now() + ((r.expiresIn || 900) - 60) * 1000 };
}

export function login(email, password) {
  // Under a burst the API refuses sign-ins it cannot hash soon (503 AUTH_BUSY, Retry-After): wait and retry, as a
  // real client should. Each refusal still counts in http_req_failed.
  for (let attempt = 1; ; attempt++) {
    const res = post("/api/v1/auth/login", { email, password }, null, {}, { name: "auth.login" });
    if (res.status !== 503 || attempt >= 10) return tokens(mustJson(res, "login"));
    authBusy.add(1);
    sleep(Number(res.headers["Retry-After"] || 5) * (0.5 + Math.random()));
  }
}

/**
 * Authenticated GET/POST for one virtual user. A 401 (access token expired, 15 min) triggers one refresh, as a real
 * client would; the refresh rotates the refresh token.
 */
export class Client {
  constructor(tenant) {
    this.tenant = tenant;
    this.tokens = login(tenant.email, tenant.password);
  }
  request(method, path, body, name, kind = "read") {
    const send = () => {
      const params = { headers: Object.assign({}, JSON_HEADERS, { Authorization: `Bearer ${this.tokens.access}` }), tags: { name, kind } };
      return method === "GET" ? http.get(BASE + path, params) : http.post(BASE + path, body === undefined ? null : JSON.stringify(body), params);
    };
    if (Date.now() >= this.tokens.renewAt) this.renew();
    let res = send();
    if (res.status === 401) {
      // Unexpected (revoked or expired early): counted as a failure, then recovered.
      this.renew();
      res = send();
    }
    check(res, { [`${name} 2xx`]: (r) => r.status >= 200 && r.status < 300 });
    return res;
  }
  renew() {
    const r = post("/api/v1/auth/refresh", { refreshToken: this.tokens.refresh }, null, {}, { name: "auth.refresh" });
    this.tokens = r.status === 200 ? tokens(r.json()) : login(this.tenant.email, this.tenant.password);
  }
}
