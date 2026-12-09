// Cost of OFFSET pagination at depth on the largest tenant (60 000 transactions): one user, 25 requests per page
// depth, with and without a text filter. Decides whether keyset pagination is needed (LOAD_TESTING.md).
import { Client } from "./lib.js";

const seed = JSON.parse(open("/results/seed.json"));
const pages = [0, 10, 100, 500, 1199];
export const options = { vus: 1, iterations: 1, summaryTrendStats: ["med", "p(95)", "max"], thresholds: {} };
for (const p of pages) {
  options.thresholds[`http_req_duration{name:depth p${p}}`] = ["max>=0"];
  options.thresholds[`http_req_duration{name:depth q${p}}`] = ["max>=0"];
}

export default function () {
  const c = new Client(seed.large);
  const org = `/api/v1/organizations/${seed.large.orgId}`;
  for (let round = 0; round < 25; round++) {
    for (const p of pages) {
      c.request("GET", `${org}/transactions?page=${p}&size=50`, undefined, `depth p${p}`);
      if (p <= 100) c.request("GET", `${org}/transactions?q=client&page=${p}&size=50`, undefined, `depth q${p}`);
    }
  }
}

export function handleSummary(data) {
  const lines = ["page depth (size 50) -> latency ms"];
  for (const [k, v] of Object.entries(data.metrics)) {
    const m = k.match(/^http_req_duration\{name:depth ([pq])(\d+)\}$/);
    if (m && v.values.med !== undefined) lines.push(`${m[1] === "p" ? "all      " : "q=client "} page ${m[2].padStart(4)} (offset ${String(Number(m[2]) * 50).padStart(5)}): p50=${v.values.med.toFixed(1)} p95=${v.values["p(95)"].toFixed(1)} max=${v.values.max.toFixed(1)}`);
  }
  return { "/results/pagination-summary.json": JSON.stringify(data, null, 1), stdout: lines.sort().join("\n") + "\n" };
}
