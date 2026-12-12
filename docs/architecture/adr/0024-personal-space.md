# ADR-0024 Personal space: a single-owner tenant

**Context.** KORAYA Personnel gives an individual a place for their own accounts (bank, mobile money, cash),
transactions and balances. That data must be isolated from every organization, including organizations the same
person belongs to, and no administrator of an organization may reach it, directly or indirectly. Everything the
personal product needs below the interface already exists per tenant: row-level security (ADR-0014), the access guard,
imports, categories, the change history, audit, data export and field encryption.

**Decision.** A personal space is an `organization` row with `kind = 'PERSONAL'`.

- **One per person, one member.** A unique index allows at most one personal space per creator. A database trigger
  refuses any membership other than its creator as `OWNER`, so the rule also holds against direct SQL. The kind of an
  organization never changes (trigger).
- **Business-only features cannot exist inside it.** Database triggers refuse rows in `organization_invitation`,
  `api_key`, `webhook_endpoint`, `supplier`, `expense`, `budget` and `reconciliation_run` for a personal space.
  In the application, every `Permission` declares the kinds of space it applies to, and `AccessGuard` refuses
  out-of-kind permissions with 403 `NOT_AVAILABLE_FOR_SPACE_KIND`. Budgets come back for personal spaces with their
  own consumption rule (categorized transactions, not approved expenses) in a later lot.
- **It is not an organization in the business sense.**
  - `GET /api/v1/me/organizations` lists business organizations only, so the business interface, the mobile app and
    API clients see exactly what they saw before.
  - The space is reached through `/api/v1/me/personal-space` (create once, then read). Its data stays under the usual
    tenant paths `/api/v1/organizations/{id}/…`, so RLS and the guard apply unchanged (ADR-0008).
- **Isolation is the existing one.** A business member is not a member of someone's personal space, so the guard
  answers 404 and RLS hides every row. Nothing new is trusted.
- **Account closure** erases the personal space (accounts, transactions, declarations, imports, files) through a
  `SECURITY DEFINER` purge function that only the owner role can execute. The immutability triggers recognize that
  purge and nothing else. A personal space never blocks closure: the "last owner" rule protects shared
  organizations, not a space that belongs to one person only.

**Alternatives rejected.**
- *Separate person-scoped tables filtered by `user_id`.* They would duplicate imports, categories, history, audit and
  RLS, doubling the attack surface for the same isolation.
- *A boolean on `organization`.* A closed `kind` vocabulary leaves room for other space kinds without a second
  migration of the same column.

**Consequences.**
- Business behaviour is unchanged. Every existing row gets `kind = 'BUSINESS'` by default, and the business endpoints
  are untouched apart from the kind check in the guard.
- The organization table carries business-shaped columns (`legal_name`…) that a personal space fills minimally
  (`legal_name` = "Espace personnel"). This is accepted rather than splitting the table.
