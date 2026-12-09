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
| Counterparty names in imported statements | Client's financial records (client is controller; we are processor) | tenant isolation, no secondary use |

## Principles applied in code
* Minimisation: no ID document, birth date or address is collected.
* Purpose limitation: imported data is only used for the owning organization's features.
* Integrity: immutable imported facts, append-only audit.
* Confidentiality: tenant isolation (3 levels), encrypted secrets, tokens hashed.

## Not implemented yet
* Data subject rights endpoints (export of a user's data, account deletion/anonymisation).
* Retention jobs (purge import file contents, sessions, expired tokens; anonymise users after closure).
* Records of processing activities, DPA template for clients, data location statement.
* Breach-notification procedure.
