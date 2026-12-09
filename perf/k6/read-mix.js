// k6 read-mix load test against a RUNNING local stack (docker compose up). NOT executed in this repository yet:
// k6 is not installed on the development machine. Synthetic accounts only; never point it at production.
//
//   k6 run -e BASE_URL=http://localhost:8080 -e TOKEN=<access token> -e ORG=<organization id> perf/k6/read-mix.js
//
// The token is a synthetic user's session token (or an API key `fck_…` with transaction:read / report:read scopes).
// Mind the per-user/per-key rate limit (600/min by default): raise fincore.rate-limit.limits.api locally first.
import http from 'k6/http';
import { check } from 'k6';

const base = `${__ENV.BASE_URL}/api/v1/organizations/${__ENV.ORG}`;
const params = { headers: { Authorization: `Bearer ${__ENV.TOKEN}` } };

export const options = {
  scenarios: {
    reads: { executor: 'constant-arrival-rate', rate: 50, timeUnit: '1s', duration: '2m', preAllocatedVUs: 50, maxVUs: 200 },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    'http_req_duration{kind:list}': ['p(95)<300'],
    'http_req_duration{kind:report}': ['p(95)<800'],
  },
};

export default function () {
  const r = Math.random();
  let res;
  if (r < 0.6) {
    res = http.get(`${base}/transactions?size=50`, Object.assign({ tags: { kind: 'list' } }, params));
  } else if (r < 0.85) {
    res = http.get(`${base}/transactions/summary?from=2025-01-01&to=2025-12-31`, Object.assign({ tags: { kind: 'report' } }, params));
  } else {
    res = http.get(`${base}/reports/cash-flow?from=2025-01-01&to=2025-12-31&granularity=MONTH`, Object.assign({ tags: { kind: 'report' } }, params));
  }
  check(res, { 'status 200': (x) => x.status === 200 });
}
