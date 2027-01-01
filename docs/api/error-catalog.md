# Error catalog

Every error is `application/problem+json` (RFC 9457):

```json
{
  "type": "https://docs.fincore.local/errors/weak-password",
  "title": "Unprocessable Content",
  "status": 422,
  "detail": "Password must contain at least 12 characters",
  "instance": "/api/v1/auth/register",
  "code": "WEAK_PASSWORD",
  "traceId": "5b0b3c1e-…",
  "errors": { "email": "must not be blank" }
}
```

Clients must branch on `code`, never on `detail` (wording may change). `traceId` equals the `X-Request-Id` response
header and appears in server logs. `errors` is present only for field validation. Responses never contain stack
traces, SQL, or internal class names (`FoundationTest` checks this for malformed JSON).

Import **row** errors (`INVALID_DATE`, `INVALID_AMOUNT`, …) are not HTTP errors: they are listed by
`GET /imports/{id}/errors` with the row number, column and code.

## 400 Bad Request
| Code | Meaning |
|---|---|
| MALFORMED_REQUEST | Unparseable JSON, wrong types, missing parameter/header/part, invalid multipart |

## 401 Unauthorized
| Code | Meaning |
|---|---|
| UNAUTHORIZED | Missing, expired or revoked access token |
| INVALID_CREDENTIALS | Wrong email or password, unknown email, or account temporarily locked (indistinguishable on purpose) |
| INVALID_REFRESH_TOKEN | Unknown, expired or already-used refresh token (reuse revokes the session) |

## 403 Forbidden
| Code | Meaning |
|---|---|
| FORBIDDEN | Member lacks the required permission |
| EMAIL_NOT_VERIFIED | Login before email verification |
| ROLE_ESCALATION | Granting or managing a role above your own, or Owner without being Owner |
| SELF_ROLE_CHANGE | Changing your own role |
| INVITATION_EMAIL_MISMATCH | Accepting an invitation addressed to another email |
| USER_SESSION_REQUIRED | Endpoint about the person (profile, sessions, MFA, organization creation, data export, account closure) called with an API key |
| SCOPE_EXCEEDS_ROLE | Granting an API key a permission your role does not have |
| FOUR_EYES_REQUIRED | Approving your own manual match that has an amount difference, or approving/rejecting an expense you created |

## 404 Not Found
| Code | Meaning |
|---|---|
| NOT_FOUND | Resource does not exist **or** caller is not a member of the organization (deliberately indistinguishable) |

## 405 / 413 / 415
| Status | Code | Meaning |
|---|---|---|
| 405 | METHOD_NOT_ALLOWED | HTTP method not supported |
| 413 | FILE_TOO_LARGE | Multipart above 10 MB |
| 415 | UNSUPPORTED_MEDIA_TYPE | Wrong `Content-Type` |

## 409 Conflict
| Code | Meaning |
|---|---|
| CONFLICT | Generic state conflict |
| CONCURRENT_MODIFICATION | `If-Match` version is stale, or optimistic lock lost — reload and retry |
| INTEGRITY_CONFLICT | A database constraint rejected the change (e.g. concurrent duplicate) |
| ALREADY_MEMBER | Invitee is already an active member |
| DUPLICATE_NAME | Name already used in this organization (source, account, category) |
| DUPLICATE_FILE | Same file already imported or being imported into this account |
| IMPORT_NOT_RETRYABLE | Retry requested on an import that is not `FAILED` |
| IMPORT_FILE_PURGED | Retry requested on a failed import whose original file was deleted by the retention policy (409) |
| IDEMPOTENCY_REQUEST_IN_PROGRESS | Same `Idempotency-Key` is still being processed |
| MFA_ALREADY_ENABLED / MFA_NOT_PENDING | MFA enrolment state does not allow the action |
| ALREADY_RECONCILED | A transaction already has a confirmed match |
| MATCH_ALREADY_PROPOSED | The same pair is already proposed |
| INVALID_MATCH_STATE / INVALID_EXCEPTION_STATE / INVALID_EXPENSE_STATE | Workflow transition not allowed from the current state (also: receipts changed after the expense left draft) |
| DUPLICATE_SUPPLIER | Active supplier with the same name or tax id |
| SUPPLIER_ARCHIVED | Editing an archived supplier |
| BUDGET_OVERLAP | An active budget already covers this category, currency and period |
| BUDGET_BELOW_USAGE | New budget amount is below what submitted, approved and paid expenses already use; resend with `allowBelowUsage: true` to accept |
| ARCHIVED | The source, account or category is archived; restore it before editing |
| SOURCE_HAS_ACCOUNTS | A source cannot be archived while it has active accounts |
| SOURCE_ARCHIVED | An account cannot be restored while its source is archived |
| ACCOUNT_BUSY | An account cannot be archived while one of its imports is pending or processing |
| CATEGORY_IN_USE | Draft or submitted expenses, or active budgets, use the category (archive), or expenses/budgets use it as an expense category (change to INCOME) |
| INVALID_DELIVERY_STATE | Redelivering a webhook delivery that is not `DEAD` |
| TRANSACTION_ALREADY_LINKED | The imported transaction already evidences another expense's payment |
| DUPLICATE_RECEIPT | The same file (SHA-256) is already attached to this expense |
| MONTH_ALREADY_REVIEWED | This month already has a review |

## 422 Unprocessable Content
| Code | Meaning |
|---|---|
| VALIDATION_ERROR | Field validation failed (`errors` map present) |
| WEAK_PASSWORD | Password policy not met |
| INVALID_EMAIL / INVALID_PHONE | Format invalid |
| INVALID_CREDENTIALS | Current password wrong on password change or MFA disable |
| INVALID_TOKEN | Verification / reset / invitation token invalid or expired |
| INVALID_MFA_CODE | Wrong TOTP or recovery code |
| MFA_CODE_REQUIRED | Account closure by a user with two-factor authentication, without a code |
| CONFIRMATION_REQUIRED | Account closure without the exact phrase `FERMER MON COMPTE` (the pre-V2 `CLOSE MY ACCOUNT` is still accepted, deprecated) |
| INVALID_IF_MATCH | `If-Match` header is not a version number |
| INVALID_IDEMPOTENCY_KEY | Key not 8–128 safe characters |
| IDEMPOTENCY_KEY_REUSED | Same key sent with a different request |
| INVALID_CURRENCY | Not an ISO 4217 code supported by the platform |
| INVALID_AMOUNT / INVALID_AMOUNT_PRECISION | Amount not parseable, or more decimals than the currency allows |
| INVALID_PERIOD / PERIOD_TOO_LARGE | Date range missing (reports require `from` and `to`), inverted, or above the allowed span |
| INVALID_MAPPING | Column mapping incomplete or inconsistent |
| EMPTY_FILE / FILE_TOO_LARGE / FILE_TYPE_MISMATCH / UNSUPPORTED_FORMAT | Upload rejected before processing |
| FILE_INFECTED | 422. Rejected by the ClamAV scanner (ADR-0016) |
| SCAN_UNAVAILABLE | 503. Scanning is enabled but clamd gave no verdict (down, timeout, error); nothing was stored, retry later |
| TOO_MANY_RECEIPTS | An expense holds at most 5 receipts (ADR-0023) |
| INVALID_PUSH_TOKEN | Push device token is not an Expo push token |
| REASON_REQUIRED | Reject / reverse / resolve without a reason |
| CURRENCY_MISMATCH | Matching transactions in different currencies |
| INVALID_MATCH_SIDE | Statement and book sides not from the expected accounts |
| LAST_OWNER | Removing or demoting the last active Owner, or closing the account of an organization's only Owner (the message lists the organizations) |
| MONTH_REVIEW_OPEN_ITEMS | The month still has open items; resend with `acknowledgeOpenItems=true` to complete the review anyway |
| INVALID_MONTH | `month` is not YYYY-MM, is not finished, or is more than five years old |
| INVALID_SUPPLIER / INVALID_CATEGORY / INVALID_TRANSACTION | Referenced supplier, category (or an INCOME category used for an expense) or transaction not found in this organization |
| INVALID_DATE | Expense date in the future / older than 10 years, due date before expense date, payment date in the future |
| BUDGET_EXCEEDED | Approval would exceed the budget; resend with `acknowledgeBudgetOverrun: true` and a reason |
| PAYMENT_AMOUNT_MISMATCH | Linked transaction is not a debit of exactly the expense amount |
| INVALID_SCOPE | Unknown permission, or one an API key can never carry |
| TOO_MANY_API_KEYS / TOO_MANY_WEBHOOKS | Per-organization limit reached (25 active keys, 10 endpoints) |
| INVALID_WEBHOOK_URL | Not https, credentials or fragment in the URL, unresolvable host, or a non-public address (SSRF protection) |
| INVALID_EVENT_TYPE | Event type not in the catalogue |
| WEBHOOK_DISABLED | Ping or redelivery on a disabled endpoint |
| EXPORT_TOO_LARGE / AGGREGATE_OVERFLOW | Export above the row cap, or a sum outside the 64-bit range |

## Personal space (KORAYA Personnel, ADR-0024/0025)
When the server runs with `fincore.personal.enabled=false`, every personal path answers `404 NOT_FOUND`, exactly like an unknown organization.

| Status | Code | Meaning |
|---|---|---|
| 403 | NOT_AVAILABLE_FOR_SPACE_KIND | The operation exists in business organizations only (or personal spaces only) |
| 404 | PERSONAL_SPACE_NOT_FOUND | `GET /me/personal-space` before the space is opened |
| 409 | IMPORTED_IS_IMMUTABLE / EDIT_INSTEAD | An imported operation is corrected, never edited; a declared one is edited, never corrected |
| 409 | EXCLUDED / ALREADY_EXCLUDED / NOT_EXCLUDED | Exclusion state does not allow the action |
| 409 | CANCELLED | The operation or transfer is cancelled: it never changes again and a cancelled transfer is never unlinked |
| 409 | ALREADY_CANCELLED | Second cancellation, or replacement of a transfer already cancelled or replaced |
| 409 | IMPORTED_NOT_CANCELLABLE | An imported operation is excluded or corrected, never cancelled |
| 409 | IMPORTED_LEG | A transfer with an imported leg is unlinked, not cancelled |
| 409 | ALREADY_LINKED / ALREADY_WITHDRAWN | Operation already a transfer leg; balance declaration already withdrawn |
| 422 | TRANSFER_LEG / TRANSFER_LEG_DIRECTION | Acting on one leg alone (exclude, correct, cancel) or flipping its direction; act on the transfer |
| 422 | TRANSFER_DIRECTION / TRANSFER_AMOUNT_MISMATCH / SAME_ACCOUNT / SAME_TRANSACTION | Transfer shape: debit to credit, received never above sent in one currency, two different accounts |
| 422 | RECEIVED_AMOUNT_REQUIRED | Transfer across currencies without the received amount (no rate is invented) |
| 422 | HAS_ACTIVE_CORRECTION / CORRECTED_ROW_INCLUDED | Re-including would count the same money twice |
| 422 | CATEGORY_KIND_MISMATCH | An INCOME category holds money in only, an EXPENSE category money out only (ANY: both); also refused when a kind change or an archive reassignment would contradict existing operations |
| 422 | PERIOD_TOO_LONG | Overview or analytics period above 5 years, or too much detail for one analytics answer |

## 429 Too Many Requests
| Code | Meaning |
|---|---|
| RATE_LIMITED | Per-IP limit or per-API-key limit exceeded; honour `Retry-After` |

## 500
| Code | Meaning |
|---|---|
| INTERNAL_ERROR | Unexpected failure; details only in server logs under the `traceId` |
