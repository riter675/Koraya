// Seeds the P2 fictional ledger (docs/personal/p2-mockups/ledger.py, 1-13 December 2026) as a KORAYA Personnel space,
// through the BFF, against the local docker compose stack + Mailpit (D6): three accounts, declarations, imported and
// declared operations, an excluded duplicate, two transfers (one with a 500 fee). It then reads the backend's figures
// back and fails unless they equal the ledger's (248 350 estimated, net + 188 850).
// One deliberate difference with the mockups: the backend counts operations dated strictly after a declaration
// (« au soir du »), so the declarations the mockups date « 1 déc. » are made on the evening of 30 November. Synthetic data only; never point this at a shared or production
// backend. The backend must run with PERSONAL_ENABLED=true (the local compose default).
// Usage: node tests/integration/seed-personal.mjs [baseUrl] [--arrival | --large-import] > <file outside the repo>
// The generated test credentials are written to stdout as JSON, nowhere else.
const BASE = process.argv.slice(2).find((a) => !a.startsWith("--")) ?? "http://localhost:3000";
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
  return async function call(method, path, body, extraHeaders = {}, asText = false) {
    const headers = { cookie: cookie(), ...extraHeaders };
    if (method !== "GET") { headers["x-koraya-csrf"] = "1"; headers.origin = BASE; }
    let payload;
    if (body instanceof FormData) payload = body;
    else if (body !== undefined) { headers["content-type"] = "application/json"; payload = JSON.stringify(body); }
    let res = await fetch(BASE + path, { method, headers, body: payload, redirect: "manual" });
    // The backend allows 5 registrations a minute per address (fixed window). Several seeds in a row may reach it:
    // wait for the next window once, rather than weakening the limit for tests.
    if (res.status === 429 && path.endsWith("/auth/register")) {
      await new Promise((r) => setTimeout(r, 61_000));
      res = await fetch(BASE + path, { method, headers, body: payload, redirect: "manual" });
    }
    store(res);
    const text = await res.text();
    if (asText && res.status < 400) return text;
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
// --arrival: a verified person with no personal space yet, to walk through the arrival flow (P3.1).
if (process.argv.includes("--arrival")) {
  process.stdout.write(JSON.stringify({ base: BASE, person }, null, 2) + "\n");
  process.exit(0);
}

const space = await call("POST", "/bff/api/v1/me/personal-space", { defaultCurrency: "XOF" });
const base = `/bff/api/v1/organizations/${space.id}`;
const key = () => ({ "Idempotency-Key": crypto.randomUUID() });
const d = (day) => `2026-12-${String(day).padStart(2, "0")}`;
const fr = (day) => `${String(day).padStart(2, "0")}/12/2026`;
const assertEq = (label, got, want) => { if (got !== want) throw new Error(`${label}: backend says ${got}, ledger says ${want}`); };

// The same names as the onboarding creates (features/personal/onboarding.ts).
async function account(type, name) {
  const src = await call("POST", `${base}/sources`, { name, type });
  return (await call("POST", `${base}/accounts`, { sourceId: src.id, name, currency: "XOF" })).id;
}
const acc = { momo: await account("MOBILE_MONEY", "Mobile money"), bank: await account("BANK", "Banque"), cash: await account("CASH", "Espèces") };
const cats = Object.fromEntries((await call("GET", `${base}/categories`)).map((c) => [c.name, c.id]));

const mapping = JSON.stringify({ bookingDate: "Date", description: "Libellé", amount: "Montant", reference: "Référence", dateFormat: "dd/MM/yyyy", delimiter: ";" });
/** Imports [day, label, amount] lines into one account and waits for the job to complete. */
async function upload(account, lines) {
  const csv = ["Date;Libellé;Montant;Référence", ...lines.map(([day, label, amount], i) => `${fr(day)};${label};${amount};REF-${account}-${i + 1}`)].join("\n");
  const fd = new FormData();
  fd.append("file", new Blob([csv], { type: "text/csv" }), `releve-${account}.csv`);
  let job = await call("POST", `${base}/imports?accountId=${acc[account]}&mapping=${encodeURIComponent(mapping)}`, fd, key());
  for (let i = 0; i < 60 && ["PENDING", "PROCESSING"].includes(job.status); i++) {
    await new Promise((r) => setTimeout(r, 500));
    job = await call("GET", `${base}/imports/${job.id}`);
  }
  if (job.status !== "COMPLETED") throw new Error(`import ${account}: ${job.status}`);
}

// --large-import: the bank account declared at 1 FCFA, then two imported lines of 2^53 − 1 FCFA each (the backend's
// per-line import cap). The estimate, 18 014 398 509 481 983, is beyond 2^53: no JavaScript number holds it, so it is
// checked in the backend's raw JSON text, digit for digit, before the browser has to show it.
if (process.argv.includes("--large-import")) {
  await call("POST", `${base}/accounts/${acc.bank}/balance-declarations`, { balanceMinor: 1, asOfDate: "2026-11-30" }, key());
  await upload("bank", [[10, "Vente terrain A", "9007199254740991"], [10, "Vente terrain B", "9007199254740991"]]);
  const raw = await call("GET", `${base}/balances`, undefined, {}, true);
  if (!raw.includes('"estimatedBalanceMinor":18014398509481983')) throw new Error(`large import: unexpected balances ${raw.slice(0, 300)}`);
  process.stdout.write(JSON.stringify({ base: BASE, person, spaceId: space.id, accounts: acc }, null, 2) + "\n");
  process.exit(0);
}

for (const [a, minor] of [["momo", 42_000], ["bank", 3_500], ["cash", 14_000]]) {
  await call("POST", `${base}/accounts/${acc[a]}/balance-declarations`, { balanceMinor: minor, asOfDate: "2026-11-30" }, key());
}

// (day, account, label, category, amount, imported, excluded) — ledger.py OPS
const OPS = [
  [1, "bank", "Salaire novembre", "Salaire et revenus", 285000, true, false],
  [1, "cash", "Marché de Bè", "Alimentation", -6000, false, false],
  [2, "bank", "Loyer décembre", "Logement", -20000, true, false],
  [3, "cash", "Boulangerie du quartier", "Alimentation", -3500, false, false],
  [4, "momo", "Envoi à maman", "Famille et solidarité", -13500, true, false],
  [5, "cash", "Zémidjan Adidogomé", "Transport", -2500, false, false],
  [6, "cash", "Courses de la semaine", "Alimentation", -9000, false, false],
  [7, "bank", "Aide à Kossi", "Famille et solidarité", -18500, true, false],
  [9, "momo", "Pharmacie du Grand Marché", "Santé", -8150, true, false],
  [9, "momo", "Taxi-moto Bè", "Transport", -3000, true, false],
  [9, "momo", "Taxi aéroport", "Transport", -4000, true, true],
  [10, "cash", "Poisson et légumes", "Alimentation", -6000, false, false],
  [12, "cash", "Taxi-moto Tokoin", "Transport", -3500, false, false],
  [13, "momo", "Recharge crédit", "Téléphone et internet", -2000, false, false],
];

async function importCsv(account, rows) {
  await upload(account, rows.map(([day, , label, , amount]) => [day, label, amount]));
}
for (const a of ["bank", "momo"]) await importCsv(a, OPS.filter((o) => o[5] && o[1] === a));

const imported = (await call("GET", `${base}/transactions?size=200`)).items ?? [];
for (const [, a, label, cat, , , excluded] of OPS.filter((o) => o[5])) {
  const row = imported.find((t) => t.accountId === acc[a] && t.description === label);
  if (!row) throw new Error(`imported row not found: ${label}`);
  const categorized = await call("PATCH", `${base}/transactions/${row.id}/category`, { categoryId: cats[cat], version: row.version });
  if (excluded) await call("PUT", `${base}/transactions/${row.id}/exclusion`, { reason: "Doublon du relevé" }, { "If-Match": `"${categorized.version}"` });
}
for (const [day, a, label, cat, amount] of OPS.filter((o) => !o[5])) {
  await call("POST", `${base}/transactions/declared`, { accountId: acc[a], bookingDate: d(day), amountMinor: amount, description: label, categoryId: cats[cat] }, key());
}
// (day, from, to, sent, received, label) — ledger.py TRANSFERS
for (const [day, from, to, sent, received, label] of [[5, "bank", "cash", 35000, 35000, "Retrait au guichet"], [11, "bank", "momo", 50000, 49500, "Banque → Mobile money"]]) {
  await call("POST", `${base}/transfers`, { fromAccountId: acc[from], toAccountId: acc[to], amountMinor: sent, receivedAmountMinor: received, bookingDate: d(day), description: label }, key());
}

// The backend's figures must be the ledger's: the seed fails otherwise.
const balances = await call("GET", `${base}/balances`);
const byName = Object.fromEntries(balances.accounts.map((x) => [x.accountName, x.estimatedBalanceMinor]));
assertEq("mobile money", byName["Mobile money"], 64_850);
assertEq("banque", byName["Banque"], 165_000);
assertEq("espèces", byName["Espèces"], 18_500);
assertEq("total", balances.totals.find((t) => t.currency === "XOF").estimatedBalanceMinor, 248_350);
const flows = (await call("GET", `${base}/personal-overview?from=2026-12-01&to=2026-12-31`)).byCurrency.find((f) => f.currency === "XOF");
assertEq("entrées", flows.incomeMinor, 285_000);
assertEq("dépenses", flows.expensesMinor, 95_650);
assertEq("frais de virement", flows.transferFeesMinor, 500);
assertEq("net du mois", flows.netMinor, 188_850);
process.stdout.write(JSON.stringify({ base: BASE, person, spaceId: space.id, accounts: acc }, null, 2) + "\n");
