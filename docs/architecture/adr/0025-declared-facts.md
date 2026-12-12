# ADR-0025 Declared facts next to imported facts

**Context.** ADR-0002 makes KORAYA a registry: transactions are facts imported from statements, immutable, never a
verified balance. A person managing their own money also needs:
- operations no statement will ever show (cash);
- the ability to correct a mistake;
- transfers between their own accounts;
- an answer to "how much is on each account".

These needs must not weaken any guarantee given to businesses.

**Decision.** Every figure carries its origin, and each origin has its own rules.

| Origin | What it is | Can it change? |
|---|---|---|
| `IMPORT` (existing) | A row from an imported file | Never. Facts are frozen by the existing trigger, now origin-aware. Only annotations change: category, internal reference, comments, exclusion |
| `MANUAL` (new) | An operation declared by the owner of a personal space | Yes. Date, amount, description and type can be edited with optimistic locking; the first declaration is kept in `original_data`, and every change is a `transaction_change` row with old value, new value, author and reason. Account, currency and origin never change |

- **Removing without erasing: exclusion.** No transaction is ever deleted, whatever its origin. "Removing" one sets
  `excluded_at` with a mandatory reason. The row, its source data and its history stay; it no longer counts in any
  total. Exclusion can be undone, and both steps are recorded.
- **Correcting an imported operation without touching its source.** The imported row is excluded with the reason
  "corrected", and a `MANUAL` row carries the right values with `corrects_transaction_id` pointing to it. The source
  line, the file and the import job are unchanged. The two rows are linked in both directions.
- **Transfers.**
  - A `transfer` row links one outgoing (negative) and one incoming (positive) transaction of the same space, on two
    different accounts.
  - Either leg can be imported or manual, so a mobile money debit and a bank credit that are really one movement can
    be paired.
  - A transaction belongs to at most one transfer (unique indexes); a trigger checks the shape.
  - Transfers count in each account's balance and never in income or expenses.
  - A cross-currency transfer keeps each leg in its own currency: no rate is invented.
- **Balances.**
  - **Declared:** a `balance_declaration` is an append-only statement "this account held X at the end of day D", by the
    owner. A wrong one is withdrawn (kept, flagged), not edited.
  - **Estimated:** the latest active declaration plus the non-excluded transactions booked after D. It is always
    returned with its basis (`DECLARED_PLUS_FLOWS`), the declaration date and the number of transactions added.
  - **Unknown:** without a declaration there is no balance, only flows (`NONE`); nothing is presented as a balance.
  - **Imported:** a statement balance becomes a third basis when the import mapping learns to read it. It is not
    built yet.
- **Totals across accounts** are grouped by currency and never added across currencies (unchanged rule). A conversion
  will need a documented rate source and its own ADR.
- **Money.** Amounts stay `BIGINT` minor units. Sums are computed in SQL as NUMERIC and converted exactly. A sum
  that does not fit is refused, never rounded.

**Business spaces are unchanged.** Manual entry, exclusion, transfers and balance declarations are personal-space
permissions. The trigger keeps every imported fact immutable in every space. Business reports ignore excluded rows,
of which there are none, since businesses cannot exclude.

**Consequences.** ADR-0002 still holds for imported data. The registry gains declared data that is always labelled as
such, editable only by the person it belongs to, and fully traced.
