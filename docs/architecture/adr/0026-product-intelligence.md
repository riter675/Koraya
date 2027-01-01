# ADR-0026 Product intelligence: useful help, measured by consent

**Context.** KORAYA had no way to know whether people reach a first useful result or come back for one. Some steps were
repetitive (describing the same columns at each import), and nothing told a person that someone was waiting for them.
Financial data is sensitive, and KORAYA must not be built to hold attention.

**Decision.**

*Help first, by deterministic rules.* No model, score or ranking. Each help states a fact that can be checked on screen.

| Feature | Rule |
|---|---|
| Columns reused at import | Mapping of the last accepted import of the same account. In the web form it applies only if every column exists in the file; it is announced and editable |
| First steps | Read from what exists, limited to what the role can do; gone when done or hidden |
| Month review | Counts of open items for a finished month, and who reviewed it. Locks nothing, can be reopened, is not an accounting close |
| Personal monthly summary | The backend's own totals for a finished month. No score, comparison or advice |
| Reminders | Three kinds. On by default only inside the application and only when someone else is waiting for a decision |
| "Useful / Not useful" | One changeable answer per person, summary and month; no free text |

*Reminders have limits in code.* At most two emails a week per person, silence after three emails without a return, one
unread reminder per kind and organization, no amount or name in an email, a link to the settings in each one.

*Usage is measured only with agreement.* Two independent locks: `PRODUCT_ANALYTICS_ENABLED` (off by default) and the
person's own choice (no choice means no). Refusing later erases what was recorded.
- Events come from the server, in the transaction of the action; there is no tracker in the browser, and no page view.
- The vocabulary is closed (`ProductEvent`): each property lists its allowed values, so an amount, a label or a
  category has nowhere to go. An invalid event is dropped and counted; it never fails the business action.
- People and spaces are stored as HMAC-SHA256 keys made with a dedicated secret. This is **pseudonymous, not anonymous**.
- Actions made with an API key are not measured.

*Flags are evaluated per space, never per person*, so colleagues see the same product. An experiment is a flag of kind
`EXPERIMENT`: spaces outside the percentage are the control group.

**Alternatives rejected.**
- A third-party analytics product: financial context would leave KORAYA, and the privacy page promises otherwise.
- Reusing `audit_event`: its purpose is evidence, it names people, and it cannot be erased.
- A recommendation model: no data yet to train or judge one.
- Streaks, badges, countdowns, "people like you": they serve attention, not the person.
- Billing code: no price has been tested with customers; the published terms say the trial is free.

**Consequences.**
- Measures describe people who agreed, not everyone. They may be biased and must be read that way.
- Activation is counted from the first event seen; for a space opened before the agreement it is approximate.
- Losing the pseudonym key makes it impossible to find a person's events to export or erase them: keep it with the
  other secrets. Changing it splits the history.
- Two instances may run the reminder job; the unique key `(user_id, dedup_key)` makes each reminder happen once.
- Reading a reminder is deliberately not audited (`AuditCoverageIT`, mode `NONE`): a permanent trace would be
  behaviour tracking.
- The mobile application does not show these features yet.
- Rollback: `deploy/rollback/R22__product_intelligence.sql`.
