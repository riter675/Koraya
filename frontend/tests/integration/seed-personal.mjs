// Seeds a synthetic KORAYA Personnel space through the BFF, against the local docker compose stack + Mailpit (D6).
// One fictional person, three accounts (cash, mobile money, bank), a declared balance, everyday operations, a
// transfer with a fee and a cancelled operation. Synthetic data only; never point this at a shared or production
// backend. The backend must run with PERSONAL_ENABLED=true (the local compose default).
// Usage: node tests/integration/seed-personal.mjs [baseUrl] > <file outside the repo>
// The generated test credentials are written to stdout as JSON, nowhere else.
const BASE = process.argv[2] ?? "http://localhost:3000";
const MAILPIT = process.env.MAILPIT_URL ?? "http://localhost:8025";
if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(BASE)) throw new Error("seed-personal only runs against a local BFF");

function client() {
  const jar = new Map();
  const cookie = () => [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
  const store = (res) => {
    for (const c of res.headers.getSetCookie()) {
      const [pair, ...attrs] = c.split(";");
      const [k, ...v] = pair.split("=");
      if (attrs.some((a) => /max-age=0/i.test(a)) || v.join("=") === "") jar.delete(k.trim()); else jar.set(k.trim(), v.join("="));
    }
  };
  return async function call(method, path, body, extraHeaders = {}) {
    const headers = { cookie: cookie(), ...extraHeaders };
    if (method !== "GET") { headers["x-koraya-csrf"] = "1"; headers.origin = BASE; }
    let payload;
    if (body instanceof FormData) payload = body;
    else if (body !== undefined) { headers["content-type"] = "application/json"; payload = JSON.stringify(body); }
    const res = await fetch(BASE + path, { method, headers, body: payload, redirect: "manual" });
    store(res);
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not JSON */ }
    if (res.status >= 400) throw new Error(`${method} ${path} -> ${res.status} ${text.slice(0, 300)}`);
    return json;
  };
}

async function mailToken(email, path) {
  for (let i = 0; i < 30; i++) {
    const list = await (await fetch(`${MAILPIT}/api/v1/messages?limit=100`)).json();
    for (const m of (list.messages ?? []).filter((x) => x.To?.some((t) => t.Address === email))) {
      const msg = await (await fetch(`${MAILPIT}/api/v1/message/${m.ID}`)).json();
      const match = new RegExp(`${path}[?]token=([A-Za-z0-9_-]+)`).exec(msg.Text ?? "");
      if (match) return match[1];
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`no ${path} mail for ${email}`);
}

async function user(call, email, password, firstName, lastName) {
  await call("POST", "/bff/api/v1/auth/register", { email, password, firstName, lastName });
  await call("POST", "/bff/api/v1/auth/email/verify", { token: await mailToken(email, "/verify-email") });
  const r = await call("POST", "/bff/auth/login", { email, password });
  if (r?.mfaRequired) throw new Error("unexpected MFA");
}

const run = Date.now();
const password = `Perso-${run.toString(36)}-Ledger-Quartz`;
const person = { email: `personnel+${run}@example.test`, password };
const call = client();
await user(call, person.email, password, "Afi", "Lawson");

const space = await call("POST", "/bff/api/v1/me/personal-space", { defaultCurrency: "XOF" });
const base = `/bff/api/v1/organizations/${space.id}`;
const day = (n) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
async function account(type, name) {
  const src = await call("POST", `${base}/sources`, { name: `${name} (source)`, type });
  return (await call("POST", `${base}/accounts`, { sourceId: src.id, name, currency: "XOF" })).id;
}
const cash = await account("CASH", "Espèces");
const momo = await account("MOBILE_MONEY", "T-Money");
const bank = await account("BANK", "Compte Orabank");
const cats = Object.fromEntries((await call("GET", `${base}/categories`)).map((c) => [c.name, c.id]));
const key = () => ({ "Idempotency-Key": crypto.randomUUID() });

await call("POST", `${base}/accounts/${cash}/balance-declarations`, { balanceMinor: 45_000, asOfDate: day(20) }, key());
await call("POST", `${base}/accounts/${momo}/balance-declarations`, { balanceMinor: 120_000, asOfDate: day(20) }, key());
await call("POST", `${base}/accounts/${bank}/balance-declarations`, { balanceMinor: 850_000, asOfDate: day(20) }, key());
const ops = [
  [bank, 350_000, 15, "Salaire décembre", "Salaire et revenus"],
  [cash, -2_500, 12, "Taxi-moto", "Transport"],
  [cash, -6_000, 10, "Marché d'Adawlato", "Alimentation"],
  [momo, -10_000, 9, "Recharge internet", "Téléphone et internet"],
  [momo, -25_000, 7, "Envoi à maman", "Famille et solidarité"],
  [cash, -10_000, 5, "Cotisation tontine", "Tontine"],
  [cash, -1_500, 2, "Pain et lait", "Alimentation"],
];
for (const [acc, amountMinor, n, description, cat] of ops) {
  await call("POST", `${base}/transactions/declared`, { accountId: acc, bookingDate: day(n), amountMinor, description, categoryId: cats[cat] }, key());
}
await call("POST", `${base}/transfers`, { fromAccountId: bank, toAccountId: momo, amountMinor: 50_000, receivedAmountMinor: 49_500, bookingDate: day(8), description: "Approvisionnement T-Money" }, key());
const dup = await call("POST", `${base}/transactions/declared`, { accountId: cash, bookingDate: day(2), amountMinor: -1_500, description: "Pain et lait (doublon)", categoryId: cats["Alimentation"] }, key());
await call("POST", `${base}/transactions/${dup.id}/cancellation`, { reason: "Saisie en double" }, { "If-Match": String(dup.version) });

process.stdout.write(JSON.stringify({ base: BASE, person, spaceId: space.id }, null, 2) + "\n");
