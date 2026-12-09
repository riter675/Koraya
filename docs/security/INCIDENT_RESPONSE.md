# Security incident and personal data breach procedure

Status: **engineering procedure, not yet validated by counsel.** The legal parts (notification deadline and form for
the IPDCP in Togo, for a regulator abroad, and to the persons concerned) are marked *Counsel*: they are not invented
here. If the GDPR applies, its deadline is 72 hours after becoming aware of the breach (article 33). Nothing is hosted
yet; this procedure applies from the first environment holding real data.

## 1. Roles

| Role | Who (to be named before go-live) | Does |
|---|---|---|
| Incident lead | On-call engineer | Runs the response, keeps the log, decides containment. |
| Owner / management | Repository owner | Decides on notifications and external communication. |
| Counsel | External | Qualifies the breach and the notification duties. |

A single person may hold several roles at first, but the log is kept from the first minute.

## 2. Phases (NIST SP 800-61)

### 2.1 Detect and open the incident
Inputs: the alerts in OBSERVABILITY.md (`KorayaLoginFailureSpike`, `KorayaHighErrorRate`, `KorayaBackupRepositoryUnreadable`,
etc.), a report from a client or researcher, or an anomaly in `audit_event`. Open an incident log at once: time,
source, who is aware. Every later action gets a time and an author.

### 2.2 Qualify
Questions, answered in the log:
- Is personal data involved (identity, contact details, IP addresses, organizations' financial records)? If yes, it is
  a potential **personal data breach** → inform the owner and counsel immediately; the legal clock starts now.
- Which tenants and how many people? The audit trail answers per organization:
  `SELECT organization_id, count(*) FROM audit_event WHERE occurred_at > :since AND … GROUP BY 1`.
- Confidentiality, integrity or availability? (Ransomware or deletion is a breach too.)

### 2.3 Contain (first hour)
Choose the narrowest action that stops the harm, and log it.

| Situation | Action |
|---|---|
| A user account is compromised | Disable it (`app_user.status = 'DISABLED'`) and revoke its sessions (`user_session.revoked_at`); the user resets the password. |
| An API key or webhook secret leaked | Revoke the key in the product (audited); rotate the webhook secret. |
| Database credentials leaked | Rotate the `fincore_runtime` password and restart; check `pg_stat_activity` for foreign sessions. |
| A KEK or data key is suspected leaked | Rotate per the runbook (KEK rotation, then data key rotation and re-encryption). |
| Code or dependency compromise | Stop deployments, pin the last known-good image digest, rebuild from a verified commit. |
| Ongoing attack on sign-in | The rate limits and lockout act automatically; block the source at the edge if needed. |

Never delete logs, audit entries or affected data during containment: they are evidence. The audit table is
append-only for the application by design (ADR-0020).

### 2.4 Investigate
Sources: `audit_event` (append-only, per tenant, with request ids), application logs (structured JSON, no secrets or
tokens), PostgreSQL logs, the edge/load balancer logs, CI history. Write the timeline: first sign, entry point, what
was accessed or changed, when it stopped.

### 2.5 Notify (*Counsel*)
- **Regulator** (IPDCP for Togo; others if counsel says they apply): deadline and form per counsel. Prepare the facts:
  nature of the breach, categories and approximate number of people and records, likely consequences, measures taken.
- **Clients (organizations)**: KORAYA is their processor for their records; inform the affected organizations without
  undue delay, with the same facts, so they can meet their own duties.
- **People concerned**: when counsel says the risk requires it; plain language, what happened, what to do (e.g. reset
  the password, watch for phishing).
- Send nothing externally without the owner's decision. Keep copies of everything sent.

### 2.6 Recover
Restore service from known-good state (DISASTER_RECOVERY.md for data), confirm with the checks in the runbook, watch
the alerts closely for at least 48 hours.

### 2.7 Learn (within two weeks)
Blameless review: timeline, root cause, what detected it and what did not, actions with owners. Add a test or an alert
for the cause when possible; update the threat model.

## 3. Register

Every incident, including those judged not to be breaches, goes into a register kept outside the product: date,
summary, qualification and why, data and people affected, notifications made (date, to whom), actions. Counsel decides
how long the register is kept.

## 4. Before go-live (checklist)

- [ ] Roles of § 1 named, with phone numbers, in the on-call document.
- [ ] Counsel has filled the *Counsel* parts: deadlines, regulator contact and form, templates for clients and people.
- [ ] Alertmanager routes critical alerts to the on-call phone (REMEDIATION_PLAN.md item 4).
- [ ] An exercise has been run once on staging (e.g. a leaked API key), and this document corrected afterwards.
