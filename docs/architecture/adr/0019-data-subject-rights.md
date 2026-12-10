# ADR-0019 Data subject rights: self-service export and account closure by anonymisation

**Context.** Togo's Loi n° 2019-014 gives people a right of access and of erasure of their personal data. The
platform holds two kinds of data about a person: their **identity** (email, name, phone, password, MFA, sessions with
IP address and user agent), for which we are controller; and **records they created inside organizations**
(imports, transactions, comments, expenses, matches), which belong to those organizations (controllers; we are
processor) and are accounting records that must not disappear when an employee leaves.

**Decision.**
* `GET /api/v1/me/data-export` returns, as a JSON attachment, the profile, sessions (IP, user agent), memberships,
  invitations received, API keys created (metadata), comments written and the person's own audit trail (newest
  10 000 events, flagged when truncated). Secrets are never exported. Session-only (no API key), rate limited,
  audited `user.data_exported`.
* `POST /api/v1/me/close` closes the account irreversibly. It requires the password, a TOTP code when MFA is on and
  the phrase `FERMER MON COMPTE` (V2; `CLOSE MY ACCOUNT` remains accepted for existing clients). It is refused with `LAST_OWNER` while the person is the only owner of an
  organization (organizations are locked first, in a stable order, so a concurrent owner removal cannot leave one
  ownerless). In one transaction it ends every membership (audited per organization), revokes API keys created by
  the person and invitations they sent, revokes invitations addressed to them and replaces that address, deletes
  sessions, tokens, MFA material and one-time tokens, then anonymises the user row: email
  `closed+<id>@account.invalid`, name `Compte ferme`, no phone, unusable random password hash, status `CLOSED`.
  A confirmation is emailed to the former address; `user.account_closed` is audited.
* The user **row is kept** (anonymised) because organization records and the audit trail reference its id. The
  email address becomes free: the person can register again as a new, unrelated account.

**Consequences.** Audit events keep the account id and the IP addresses recorded at the time: they are retained
under the audit retention policy (ADR-0018), a legal-basis choice to be confirmed by counsel. Free text written by the
person (comments, expense descriptions) stays with the organization and may contain personal data; removing it is
the organization's decision. There is no admin-initiated closure and no grace period / undo: closure is immediate.
