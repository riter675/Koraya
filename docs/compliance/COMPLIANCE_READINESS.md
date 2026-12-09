# Compliance readiness

> **This is not legal advice, and it is not a certification.** It records which technical and organizational
> controls exist in Koraya and which are missing, so that a qualified lawyer in Togo / UEMOA (and in the EU, if EU
> residents are served) can assess conformity. Nothing here states that Koraya complies with any law. Design choices
> and retention proposals are in [data-protection.md](data-protection.md).

Status scale:
- **Implemented:** in the code and tested.
- **Partial:** a mechanism exists, but something is still missing.
- **Missing:** nothing exists yet.
- **Counsel:** a legal decision is needed before any technical work.

## 1. Scope decisions that shape the analysis

| Decision | Effect | Evidence |
|---|---|---|
| Koraya does not move money, hold funds, initiate payments or issue electronic money. | It should stay outside BCEAO payment-service and e-money licensing. Counsel must confirm this for the exact offer. Any payment feature reopens the question. | ADR-0002. Transactions are imported facts and never ledger postings. |
| Each customer organization is the controller of its accounting records and of the counterparty data in its statements. Koraya acts as processor. | A processing agreement (DPA) is needed with every customer. | data-protection.md |
| Koraya is the controller of its own users' account data. | Notices, legal basis and data subject rights apply directly. | — |

## 2. Togo, law no. 2019-014 on personal data (supervised by the IPDCP)

| Expected area | Status | What exists / what is missing |
|---|---|---|
| Prior formalities with the IPDCP (declaration or authorization) | **Counsel** | Which formality applies, and when. |
| Legal basis and information notice for users | **Missing** | No privacy notice or terms in the product. |
| Minimization | **Implemented** | No ID document, birth date or address is collected. |
| Security of processing | **Partial** | Implemented: tenant isolation at 3 levels with tests (TENANT_ISOLATION.md), encryption of secrets with key rotation (ADR-0021), hashed tokens and passwords, append-only audit, least-privilege database login (ADR-0020), MFA. Missing: a hosted environment with operational controls, and an external penetration test. |
| Retention limits | **Partial** | Automated purges (ADR-0018). The periods are proposals awaiting counsel. |
| Data subject rights (access, rectification, erasure, objection) | **Partial** | Export, account closure (ADR-0019) and rectification of name and phone (`PUT /api/v1/me`) are implemented; support procedure in DATA_SUBJECT_REQUESTS.md. Missing: a screen for rectification, a verified email change, counsel's validation. |
| Transfers outside Togo / hosting location | **Counsel** | The hosting region cannot be chosen until this is settled (PRODUCTION_ARCHITECTURE.md § 6). |
| Processor obligations (DPA, sub-processors) | **Missing** | No DPA template and no published sub-processor list. |
| Breach notification | **Partial** | Engineering procedure in INCIDENT_RESPONSE.md (detection, containment, investigation, register). Deadlines, regulator form and templates: counsel. |

## 3. OHADA (SYSCOHADA accounting uniform act)

| Expected area | Status | Notes |
|---|---|---|
| Retention of accounting records and supporting documents (10 years usually cited) | **Counsel** | Completed import files and booked transactions are kept with no automatic deletion until counsel decides. Backups must cover the same period, or archives must exist (DISASTER_RECOVERY.md § 3.2). |
| Integrity and traceability of records | **Implemented** | Imported transactions cannot be modified (database trigger). Corrections leave a history. Reconciliations require four eyes. The audit trail is append-only for the application. |
| Exports usable by the accountant | **Implemented** | CSV and XLSX exports. Amounts are exact, never rounded, with no formula injection. |
| Koraya is not an accounting system of record | Note | Reports are management information. Imported bank movements are not presented as verified balances. |

## 4. UEMOA / BCEAO

| Expected area | Status | Notes |
|---|---|---|
| Licensing for payment services or e-money | **Counsel** | Expected not to apply (section 1). Must be confirmed before launch and before any feature that touches payments. |
| Anti-money laundering (CENTIF) | **Counsel** | Probably not directly applicable to a software provider without funds. Customers may use the exports for their own obligations. |
| Operational resilience expected by regulated customers (banks, microfinance institutions) | **Partial** | Backups and point-in-time restore have been rehearsed (DISASTER_RECOVERY.md). Monitoring and alerts are defined (OBSERVABILITY.md). Not done: a hosted environment, measured availability, an incident process. |

## 5. GDPR (only if EU residents' data is processed, or customers are established in the EU)

| Expected area | Status | Notes |
|---|---|---|
| Applicability | **Counsel** | Depends on the market and the customers. |
| Art. 32 security | **Partial** | Same controls as in section 2. |
| Art. 30 records of processing | **Missing** | |
| Art. 28 processor terms, sub-processors | **Missing** | |
| Art. 33/34 breach notification within 72 h | **Missing** | |
| Data protection impact assessment | **Missing** | Advisable given financial data at scale. |
| International transfers | **Counsel** | |

## 6. Security controls an auditor will ask about (cross-framework)

| Control | Status | Evidence |
|---|---|---|
| Access control and tenant isolation | Implemented | 9 systematic isolation tests (all tables, all endpoints, IDOR, concurrency); RLS. |
| Authentication | Implemented | Argon2id, TOTP MFA with recovery codes, lockout, refresh-token rotation with replay revocation. |
| Encryption at rest of secrets, key management | Implemented (KMS not active) | ADR-0021. Keys come from the secret manager; no HSM or KMS is configured. |
| Encryption in transit | Planned | TLS at the edge (PRODUCTION_ARCHITECTURE.md). Webhooks are HTTPS only. |
| Logging and audit trail | Implemented | Audit coverage is tested on every state-changing endpoint. Logs contain no secrets. |
| Backups and tested restore | Implemented and rehearsed locally | DISASTER_RECOVERY.md. Remote storage not tested. |
| Vulnerability management | Implemented in CI | Trivy (dependencies and image), Gitleaks (history), actions pinned by commit. |
| Change management | Partial | CI gates and immutable migrations. Missing: environments, approval records, separation of duties. |
| Incident response | Missing | |
| Penetration test by a third party | Missing | |

## 7. Next steps, in priority order

1. Counsel: IPDCP formality, hosting location and transfers, BCEAO scope confirmation, retention periods (accounting
   records, audit trail).
2. Privacy notice and terms in the product; DPA template; sub-processor list.
3. Breach-notification and incident-response procedure, using the existing alerts and audit trail.
4. Records of processing; DPIA.
5. Screen for the rectification endpoint (the API and the support procedure exist).
6. External penetration test on staging before the first customer.
