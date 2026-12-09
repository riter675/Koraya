# Webhooks and API keys — integrator guide

## API keys

Created by an Owner or Administrator (user session required):

```http
POST /api/v1/organizations/{orgId}/api-keys
{"name": "ERP sync", "scopes": ["TRANSACTION_READ", "REPORT_READ"], "expiresInDays": 90, "rateLimitPerMinute": 600}
```

The response contains `secret` (`fck_…`) **once**. Send it as `Authorization: Bearer fck_…`. The key:

* works only in that organization (other organizations answer 404);
* has the permissions in `scopes` **and** held by its creator's current role (demotion shrinks it, removal disables it);
* cannot carry administration or approval permissions (see `GET /api/v1/developer/catalog` for allowed scopes);
* cannot call personal endpoints (`/me`, sessions, MFA, organization creation): 403 `USER_SESSION_REQUIRED`;
* is limited to `rateLimitPerMinute` requests (429 `RATE_LIMITED` with `Retry-After`);
* expires (max 365 days) and can be revoked at once: `DELETE /api/v1/organizations/{orgId}/api-keys/{id}`.

## Webhooks

```http
POST /api/v1/organizations/{orgId}/webhooks
{"url": "https://erp.example.com/fincore", "eventTypes": ["import.completed", "expense.approved"]}
```

The response contains `secret` (`whsec_…`) **once**. Event types: `import.completed`, `import.rejected`,
`expense.submitted`, `expense.approved`, `expense.rejected`, `expense.paid`, `reconciliation.match.confirmed`
(plus `webhook.ping`, sent by `POST …/webhooks/{id}/ping`).

Request sent to your endpoint:

```http
POST /fincore HTTP/1.1
Content-Type: application/json
Fincore-Event-Id: 3f0c…            (same id on every retry: deduplicate on it)
Fincore-Event-Type: expense.approved
Fincore-Delivery-Id: 9a41…
Fincore-Signature: t=1765270000,v1=5d7c…

{"id":"3f0c…","type":"expense.approved","apiVersion":"2026-12-01","createdAt":"…","organizationId":"…",
 "data":{"expenseId":"…","status":"APPROVED","amountMinor":5000,"currency":"XOF",…}}
```

Amounts are integers in minor units of `currency`.

### Verifying a delivery

1. Read the **raw** body (before any JSON parsing).
2. From `Fincore-Signature`, take `t` and `v1`.
3. Compute `hex(HMAC-SHA256(secret, t + "." + rawBody))` and compare with `v1` in **constant time**.
4. Reject if `|now - t| > 300` seconds (replay window), then deduplicate on `Fincore-Event-Id`.

```python
import hmac, hashlib, time

def verify(secret: str, raw_body: bytes, header: str, tolerance: int = 300) -> bool:
    parts = dict(p.split("=", 1) for p in header.split(","))
    t, sig = parts["t"], parts["v1"]
    expected = hmac.new(secret.encode(), f"{t}.".encode() + raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, sig) and abs(time.time() - int(t)) <= tolerance
```

### Delivery semantics

* Answer any **2xx** quickly (within 10 s); do the work asynchronously.
* Any other answer, a timeout or a connection error is retried with exponential backoff (8 attempts in total), then
  the delivery is `DEAD`. Redirects are not followed.
* `GET …/webhooks/{id}/deliveries` shows each delivery's status, attempts, last status code and error;
  `POST …/deliveries/{deliveryId}/redeliver` re-queues a `DEAD` one.
* After 50 consecutive failed attempts the endpoint is `DISABLED`; re-enable with `PATCH` `{"status": "ACTIVE"}`
  (`If-Match` required).
* Targets must be public https addresses on an allowed port (443 by default; operators may extend the list with
  `FINCORE_WEBHOOKS_ALLOWED_PORTS`): private, loopback, link-local (cloud metadata), CGNAT and other reserved ranges
  are refused at registration and before each attempt.
* Each attempt connects to the exact address that was just checked; the host name is not resolved a second time, so
  a DNS answer that changes between the check and the connection (DNS rebinding) cannot reach an internal address.
  The certificate is still verified against the host name.
* Redirects are never followed (a `3xx` counts as a failed attempt). Only the status line of the response is read;
  the body is ignored. Connect, TLS handshake, sending and reading share one 10-second deadline.
* `POST …/rotate-secret` returns a new secret; the old one stops working immediately.
