# Data protection and regulatory notes

> Not legal advice. These notes record design choices made to stay compatible with the expected framework; a
> qualified lawyer in Togo/UEMOA must validate them before launch.

## Applicable frameworks (to be confirmed by counsel)
* **Togo — Loi n° 2019-014 relative à la protection des données à caractère personnel**, supervised by the
  IPDCP (Instance de protection des données à caractère personnel).
* **UEMOA / BCEAO** rules on payment services and electronic money. The platform is designed *not* to fall into these
  activities: it never holds funds, initiates payments or issues e-money (ADR-0002). Any future payment feature
  changes that analysis.
* **OHADA** accounting uniform act (SYSCOHADA) — retention of accounting records (10 years is the usual
  reference for supporting documents; confirm).
* Anti-money-laundering obligations (CENTIF) do not apply directly to a software provider that does not handle funds,
  but clients may rely on exports for their own obligations.

## Personal data processed
| Data | Purpose | Protection |
|---|---|---|
| User email, name, phone | Account, notifications | access-controlled; not in logs except masked in audit |
| Password | Authentication | Argon2id hash only |
| TOTP secret | MFA | AES-256-GCM at rest |
| IP address, user agent | Security, audit | audit log, sessions |
| Completed steps (usage measurement), **only if the person agreed and the operator switched it on** | Understand what helps and what blocks | HMAC keys instead of identifiers, closed vocabulary, no amount, label or category (ADR-0026). Pseudonymous: still personal data |
| Reminders, reminder choices, month reviews, usefulness answers | Service asked for by the person | generic text, per-person or tenant isolation |
| Counterparty names in imported statements | Client's financial records (client is controller; we are processor) | tenant isolation, no secondary use |

## Principles applied in code
* Minimisation: no ID document, birth date or address is collected.
* Purpose limitation: imported data is only used for the owning organization's features.
* Integrity: immutable imported facts, append-only audit.
* Confidentiality: tenant isolation (3 levels), encrypted secrets, tokens hashed.

## Retention (ADR-0018)
A daily job (`RetentionService`) deletes data whose period is over; each run is audited with its counts. Periods
below are **engineering proposals to be validated by counsel**; all are configurable (`fincore.retention.*`).

| Data | Period | Status |
|---|---|---|
| Sessions (IP address, user agent) | 90 days after expiry/revocation | automated |
| Expired token hashes, MFA challenges, one-time tokens | 7 days after expiry | automated |
| Finished outbox events | 30 days (DEAD: 180 days) | automated |
| Finished webhook deliveries | 90 days | automated |
| Raw files and raw rows of rejected/failed imports | 90 days | automated |
| Raw files of completed imports | kept | **legal period to decide** (OHADA: 10 years usually cited for supporting documents) |
| Usage events | 13 months (395 days); at once on refusal or account closure | automated |
| Reminders | 180 days | automated |
| Booked transactions, matches, expenses | kept | accounting records of the client (controller); period set by the client's obligations |
| Audit events | kept; deletable only by an operator through `audit_purge_before()` (cutoff ≥ 1 year) | **legal period to decide** (proposal: 10 years, aligned with accounting records) |

## Data subject rights (ADR-0019)
* **Access / portability**: `GET /api/v1/me/data-export` (JSON, session only, audited).
* **Erasure**: `POST /api/v1/me/close` anonymises the account (identity, sessions, MFA, tokens, invitations) and ends
  memberships; refused while the person is an organization's only owner. Records created inside organizations stay
  with them (the organization is controller of its accounting records).
* **Rectification**: `PUT /api/v1/me` replaces the first name, last name and phone (audited `auth.profile.updated`
  with the names of the changed fields, never the values). The email address is the sign-in identifier and is not
  editable yet (needs a verified change flow). No screen uses the endpoint yet.
* Requests that cannot be served self-service follow [DATA_SUBJECT_REQUESTS.md](DATA_SUBJECT_REQUESTS.md).

## Before switching usage measurement on
`PRODUCT_ANALYTICS_ENABLED` stays `false` until all of this is done:
1. Counsel confirms the legal basis, the wording of the question and the period, for Togo (law 2019-014) and the GDPR.
2. The IPDCP formalities are settled.
3. The published privacy page (updated with this change) is reviewed.
4. The pseudonym key exists and is backed up with the other secrets.

## Not implemented yet
* Records of processing activities, DPA template for clients, data location statement.
* Breach notification: the engineering procedure exists ([INCIDENT_RESPONSE.md](../security/INCIDENT_RESPONSE.md));
  the legal deadlines and recipients are to be confirmed by counsel.
