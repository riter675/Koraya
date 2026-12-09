# ADR-0009 Invitation-based membership

**Context.** Adding a user to an organization by user id or email would let any admin attach a stranger's account to
their tenant, and would confirm whether an email has an account (enumeration).

**Decision.** `POST /organizations/{id}/members` creates an *invitation* (token emailed via the outbox, 7-day expiry,
stored hashed). The invitee accepts with `POST /invitations/accept` while authenticated with the invited email.
Role rules: nobody may grant a role above their own; only an Owner may grant Owner; nobody changes their own role;
the last active Owner cannot be removed or demoted (checked under a row lock on the organization).

**Consequences.** One extra step for onboarding. No enumeration through the members endpoint; the response is the
same whether or not the email has an account.
