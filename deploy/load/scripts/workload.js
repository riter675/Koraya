// Koraya API workload. PROFILE = baseline | normal | peak | stress | soak | recovery (docs/operations/LOAD_TESTING.md).
// Each virtual user is one tenant's owner (one user per tenant, as at SME scale), so the per-user API limit is not
// what is being measured. Mix per iteration, with a think time of 1-3 s like a person using the web app:
// transaction list (first pages), text search, period summary, cash-flow report, reconciliation report,
// organization details, and one write in ten (comment on a transaction).
import { sleep } from "k6";
import { Client } from "./lib.js";

const seed = JSON.parse(open("/results/seed.json"));
const PROFILE = __ENV.PROFILE || "baseline";

const profiles = {
  baseline: { executor: "constant-vus", vus: 1, duration: "2m" },
  normal: { executor: "ramping-vus", stages: [{ duration: "1m", target: 30 }, { duration: "4m", target: 30 }] },
  peak: { executor: "ramping-vus", stages: [{ duration: "2m", target: 120 }, { duration: "3m", target: 120 }] },
  stress: {
    executor: "ramping-vus",
    stages: [{ duration: "2m", target: 150 }, { duration: "2m", target: 300 }, { duration: "2m", target: 500 }, { duration: "2m", target: 800 }, { duration: "1m", target: 0 }],
  },
  soak: { executor: "constant-vus", vus: 40, duration: __ENV.SOAK_DURATION || "30m" },
};

const scenarios = PROFILE === "recovery"
  ? {
      before: { executor: "constant-vus", vus: 20, duration: "2m", tags: { phase: "before" } },
      spike: { executor: "constant-vus", vus: 600, duration: "1m", startTime: "2m", tags: { phase: "spike" } },
      after: { executor: "constant-vus", vus: 20, duration: "3m", startTime: "3m", tags: { phase: "after" } },
    }
  : { [PROFILE]: profiles[PROFILE] };

export const options = {
  scenarios,
  summaryTrendStats: ["avg", "min", "med", "p(90)", "p(95)", "p(99)", "max"],
  // Targets (not guarantees): see LOAD_TESTING.md. A crossed threshold marks the run as failed, it is reported as is.
  thresholds: {
    http_req_failed: ["rate<0.01"],
    "http_req_duration{kind:read}": ["p(95)<500", "p(99)<1500"],
    "http_req_duration{kind:write}": ["p(95)<800"],
  },
};
// Declared so the summary carries per-endpoint and per-phase percentiles (k6 only aggregates declared sub-metrics).
const names = ["transactions.list", "transactions.search", "transactions.summary", "reports.cash_flow", "reports.reconciliation", "organizations.get", "transactions.comment", "auth.refresh", "auth.login"];
for (const n of names) {
  options.thresholds[`http_req_duration{name:${n}}`] = ["max>=0"];
  options.thresholds[`http_reqs{name:${n}}`] = ["count>=0"];
}
if (PROFILE === "recovery") for (const ph of ["before", "spike", "after"]) options.thresholds[`http_req_duration{phase:${ph}}`] = ["max>=0"];

const tenants = seed.tenants;
let client;
let txIds = [];
const terms = ["loyer", "client", "mobile", "facture", "ceet", "salaire"];
const year = new Date().getUTCFullYear();

function get(path, name) {
  return client.request("GET", path, undefined, name, "read");
}

export default function () {
  if (!client) client = new Client(tenants[(__VU - 1) % tenants.length]);
  const org = `/api/v1/organizations/${client.tenant.orgId}`;
  const r = Math.random();
  if (r < 0.30) {
    const page = Math.floor(Math.random() * 3);
    const res = get(`${org}/transactions?page=${page}&size=50`, "transactions.list");
    if (res.status === 200 && txIds.length === 0) txIds = (res.json().items || []).map((t) => t.id);
  } else if (r < 0.45) {
    get(`${org}/transactions?q=${terms[Math.floor(Math.random() * terms.length)]}&size=50`, "transactions.search");
  } else if (r < 0.55) {
    get(`${org}/transactions/summary?from=${year - 1}-01-01&to=${year}-12-31`, "transactions.summary");
  } else if (r < 0.70) {
    get(`${org}/reports/cash-flow?from=${year - 1}-01-01&to=${year}-12-31&granularity=MONTH`, "reports.cash_flow");
  } else if (r < 0.80) {
    get(`${org}/reports/reconciliation?from=${year - 1}-01-01&to=${year}-12-31`, "reports.reconciliation");
  } else if (r < 0.90) {
    get(`/api/v1/organizations/${client.tenant.orgId}`, "organizations.get");
  } else {
    if (txIds.length === 0) {
      const res = get(`${org}/transactions?size=50`, "transactions.list");
      if (res.status === 200) txIds = (res.json().items || []).map((t) => t.id);
    }
    if (txIds.length > 0) {
      const id = txIds[Math.floor(Math.random() * txIds.length)];
      client.request("POST", `${org}/transactions/${id}/comments`, { body: `Contrôle de charge ${__VU}-${__ITER}` }, "transactions.comment", "write");
    }
  }
  sleep(1 + Math.random() * 2);
}

export function handleSummary(data) {
  const out = {};
  out[`/results/${PROFILE}-summary.json`] = JSON.stringify(data, null, 1);
  out.stdout = textReport(data);
  return out;
}

function fmt(v) { return v === undefined ? "-" : v.toFixed(1); }

function textReport(data) {
  const m = data.metrics;
  const lines = [`profile=${PROFILE}`];
  const d = m.http_req_duration.values;
  lines.push(`requests=${m.http_reqs.values.count} rps=${fmt(m.http_reqs.values.rate)} failed=${(m.http_req_failed.values.rate * 100).toFixed(2)}% max_vus=${m.vus_max.values.max}`);
  lines.push(`all: p50=${fmt(d.med)} p95=${fmt(d["p(95)"])} p99=${fmt(d["p(99)"])} max=${fmt(d.max)} ms`);
  for (const [k, v] of Object.entries(m)) {
    const match = k.match(/^http_req_duration\{(name|phase):([^}]+)\}$/);
    if (match) {
      const n = m[`http_reqs{${match[1]}:${match[2]}}`];
      lines.push(`${match[1]}=${match[2]}: p50=${fmt(v.values.med)} p95=${fmt(v.values["p(95)"])} p99=${fmt(v.values["p(99)"])} n=${n ? n.values.count : "-"}`);
    }
  }
  for (const [k, v] of Object.entries(m)) {
    if (k.startsWith("http_req_duration{kind") || k === "http_req_failed") lines.push(`threshold ${k}: ${Object.values(v.thresholds || {}).every((t) => t.ok) ? "ok" : "CROSSED"}`);
  }
  return lines.join("\n") + "\n";
}
