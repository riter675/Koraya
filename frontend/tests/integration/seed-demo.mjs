// Seeds a synthetic demo organization through the BFF, against the local docker compose stack + Mailpit.
// Two users (an author and an approver), a bank statement and the books, a supplier, a category, a budget
// and a submitted expense. Synthetic data only; never point this at a shared or production backend.
// Usage: node tests/integration/seed-demo.mjs [baseUrl] > <file outside the repo>
// The generated test credentials are written to stdout as JSON, nowhere else.
const BASE = process.argv[2] ?? "http://localhost:3000";
const MAILPIT = process.env.MAILPIT_URL ?? "http://localhost:8025";
if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(BASE)) throw new Error("seed-demo only runs against a local BFF");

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
const password = `Demo-${run.toString(36)}-Ledger-Quartz`;
const owner = { email: `owner+${run}@example.test`, password };
const approver = { email: `approver+${run}@example.test`, password };
const a = client();
const b = client();

await user(a, owner.email, password, "Ama", "Mensah");
await user(b, approver.email, password, "Kofi", "Agbeko");

const org = await a("POST", "/bff/api/v1/organizations", { legalName: `Atelier Démo ${run % 10000} SARL`, country: "TG", defaultCurrency: "XOF" });
const orgId = org.id;
const api = (p) => `/bff/api/v1/organizations/${orgId}${p}`;

await a("POST", `/bff/api/v1/organizations/${orgId}/members`, { email: approver.email, role: "FINANCE_MANAGER" });
await b("POST", "/bff/api/v1/invitations/accept", { token: await mailToken(approver.email, "/invitations/accept") });

const bank = await a("POST", api("/sources"), { name: "Banque Démo", type: "BANK" });
const books = await a("POST", api("/sources"), { name: "Comptabilité", type: "INTERNAL_BOOKS" });
const bankAcc = await a("POST", api("/accounts"), { sourceId: bank.id, name: "Compte courant", currency: "XOF", identifier: "TG000000001234" });
const bookAcc = await a("POST", api("/accounts"), { sourceId: books.id, name: "Banque (521)", currency: "XOF" });

const now = new Date();
const day = (d) => `${String(d).padStart(2, "0")}/${String(now.getUTCMonth() + 1).padStart(2, "0")}/${now.getUTCFullYear()}`;
const statement = [
  "Date;Libellé;Montant;Référence",
  `${day(1)};Virement client Société Alpha;1250000;VIR-0001`,
  `${day(2)};Loyer bureau décembre;-350000;PRL-0002`,
  `${day(3)};Paiement mobile money Beta;-48500;MM-0003`,
  `${day(4)};Frais de tenue de compte;-2500;FRS-0004`,
  `${day(5)};Encaissement chèque Gamma;400000;CHQ-0005`,
].join("\n");
const ledger = [
  "Date;Libellé;Montant;Référence",
  `${day(1)};Facture F-101 Alpha;1250000;VIR-0001`,
  `${day(2)};Loyer bureau;-350000;PRL-0002`,
  `${day(3)};Fournitures Beta;-48000;MM-0003`,
  `${day(6)};Encaissement Gamma;400000;CHQ-0005`,
].join("\n");
const mapping = JSON.stringify({ bookingDate: "Date", description: "Libellé", amount: "Montant", reference: "Référence", dateFormat: "dd/MM/yyyy", delimiter: ";" });
async function importCsv(accountId, name, csv) {
  const fd = new FormData();
  fd.append("file", new Blob([csv], { type: "text/csv" }), name);
  return a("POST", api(`/imports?accountId=${accountId}&mapping=${encodeURIComponent(mapping)}`), fd, { "idempotency-key": crypto.randomUUID() });
}
const imports = [await importCsv(bankAcc.id, "releve-demo.csv", statement), await importCsv(bookAcc.id, "grand-livre-demo.csv", ledger)];

const category = await a("POST", api("/categories"), { name: "Fournitures", kind: "EXPENSE" });
const supplier = await a("POST", api("/suppliers"), { name: "Papeterie du Golfe", taxId: "TG-1000123", email: "contact@papeterie.example.test" });
const first = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}-01`;
const last = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0)).toISOString().slice(0, 10);
await a("POST", api("/budgets"), { name: "Fournitures du mois", categoryId: category.id, currency: "XOF", amount: 100000, periodStart: first, periodEnd: last, warningThresholdPct: 80 });
const expense = await a("POST", api("/expenses"), { description: "Ramettes et toner", amount: 120000, currency: "XOF", expenseDate: now.toISOString().slice(0, 10), supplierId: supplier.id, categoryId: category.id, invoiceReference: "PG-2026-118" }, { "idempotency-key": crypto.randomUUID() });
const expenseId = (typeof expense === "string" ? JSON.parse(expense) : expense).id;
await a("POST", api(`/expenses/${expenseId}/submit`));

console.log(JSON.stringify({ base: BASE, orgId, owner, approver, accounts: { bank: bankAcc.id, books: bookAcc.id }, imports: imports.map((i) => i.status), expenseId }, null, 2));
