// Creates the load-test data set through the public API, exactly as customers would:
// TENANTS organizations (one owner each, one bank account, ROWS imported transactions over a year) and one large
// tenant with LARGE_ROWS transactions (pagination and search at volume). Writes /results/seed.json.
import http from "k6/http";
import { fail, sleep } from "k6";
import { mustJson, post, login, mailToken, BASE } from "./lib.js";

const TENANTS = Number(__ENV.TENANTS || 40);
const ROWS = Number(__ENV.ROWS || 2000);
const LARGE_ROWS = Number(__ENV.LARGE_ROWS || 60000);

export const options = { setupTimeout: "60m", vus: 1, iterations: 1 };

const words = ["Virement client", "Paiement fournisseur", "Loyer", "Frais bancaires", "Mobile money", "Salaire", "Facture", "Encaissement chèque", "Carburant", "Électricité CEET", "Eau TdE", "Assurance"];

function csv(rows, seed) {
  const lines = ["date,amount,description,ref"];
  const start = Date.UTC(new Date().getUTCFullYear() - 1, new Date().getUTCMonth(), 1);
  for (let i = 0; i < rows; i++) {
    const day = new Date(start + ((i * 7919 + seed) % 365) * 86400000).toISOString().slice(0, 10);
    const sign = (i + seed) % 3 === 0 ? 1 : -1;
    const amount = sign * (1000 + ((i * 104729 + seed * 31) % 2000000));
    lines.push(`${day},${amount},${words[(i + seed) % words.length]} ${i % 97},R${seed}-${i}`);
  }
  return lines.join("\n");
}

function tenant(i, password, rows) {
  const email = `load+${Date.now()}-${i}@example.test`;
  mustJson(post("/api/v1/auth/register", { email, password, firstName: "Charge", lastName: `T${i}` }), "register");
  mustJson(post("/api/v1/auth/email/verify", { token: mailToken(email, "/verify-email") }), "verify");
  const t = login(email, password).access;
  const org = mustJson(post("/api/v1/organizations", { legalName: `Charge ${i} SARL`, country: "TG", defaultCurrency: "XOF" }, t), "org");
  const src = mustJson(post(`/api/v1/organizations/${org.id}/sources`, { name: "Banque", type: "BANK" }, t), "source");
  const acc = mustJson(post(`/api/v1/organizations/${org.id}/accounts`, { sourceId: src.id, name: "Compte courant", currency: "XOF" }, t), "account");
  const mapping = encodeURIComponent(JSON.stringify({ bookingDate: "date", amount: "amount", description: "description", reference: "ref" }));
  const jobs = [];
  for (let done = 0, part = 0; done < rows; part++) {
    const n = Math.min(20000, rows - done);
    const res = http.post(`${BASE}/api/v1/organizations/${org.id}/imports?accountId=${acc.id}&mapping=${mapping}`,
      { file: http.file(csv(n, i * 1000 + part), `releve-${part}.csv`, "text/csv") },
      { headers: { Authorization: `Bearer ${t}`, "Idempotency-Key": `seed-${org.id}-${part}` } });
    jobs.push(mustJson(res, "import").id);
    done += n;
  }
  for (const job of jobs) {
    for (let k = 0; ; k++) {
      const s = http.get(`${BASE}/api/v1/organizations/${org.id}/imports/${job}`, { headers: { Authorization: `Bearer ${t}` } }).json();
      if (s.status === "COMPLETED") break;
      if (["FAILED", "REJECTED", "COMPLETED_WITH_ERRORS"].includes(s.status)) fail(`import ${job}: ${s.status}`);
      if (k > 3000) fail(`import ${job} did not finish`);
      sleep(1);
    }
  }
  return { email, password, orgId: org.id, accountId: acc.id, rows };
}

export function setup() {
  const password = `Load-${Date.now().toString(36)}-Quartz-Ledger`;
  const t0 = Date.now();
  const tenants = [];
  for (let i = 0; i < TENANTS; i++) tenants.push(tenant(i, password, ROWS));
  const large = tenant(TENANTS, password, LARGE_ROWS);
  return { createdAt: new Date().toISOString(), seconds: Math.round((Date.now() - t0) / 1000), tenants, large };
}

export default function () {}

export function handleSummary(data) {
  if (!data.setup_data) return { stdout: "seed failed\n" };
  const d = data.setup_data;
  return {
    "/results/seed.json": JSON.stringify(d, null, 1),
    stdout: `seeded ${d.tenants.length} tenants x ${d.tenants[0].rows} rows + 1 tenant x ${d.large.rows} rows in ${d.seconds}s\n`,
  };
}
