# Data subject requests: support procedure

Status: **engineering procedure, to be validated by counsel** (legal deadlines, identity checks, who answers). It covers
the requests a person cannot serve alone in the product. Self-service paths come first; support never does by hand
what the product does.

## 1. Self-service (no ticket needed)

| Right | How | Audit action |
|---|---|---|
| Access, portability | Account page → export, or `GET /api/v1/me/data-export` | `user.data_exported` |
| Rectification of name and phone | `PUT /api/v1/me` | `auth.profile.updated` (field names only) |
| Erasure | Account page → close, or `POST /api/v1/me/close` (anonymisation, ADR-0019) | `user.account_closed` |

## 2. Requests that need support

| Request | Procedure |
|---|---|
| The person lost access to the account | Never act on an email alone. Ask them to use password reset first. If the mailbox is lost too, identity must be checked by a means decided with counsel; until then, refuse and log the request. |
| Change of email address | Not supported yet (no verified change flow). Suggest: open a new account, ask the organization owner to invite it, then close the old one. |
| An organization holds data about the person (free-text comments, supplier records) | The organization is the controller of its records: forward the request to its owner, who edits or deletes the record in the product. KORAYA acts as a processor and does not edit client records itself. |
| Objection or restriction | Forward to counsel; there is no product switch for it. |

## 3. Handling every request

1. Record it: date received, channel, the type of request, the account id (never the content of the data) in the
   support tool, with the legal deadline given by counsel.
2. Check identity with the means above; answer only through the account's verified email address.
3. Serve it with the product paths of § 1, or forward it per § 2. Never run SQL on production to change personal
   data: if a manual fix is unavoidable, it goes through a reviewed script, run by two people, and is noted in the
   ticket.
4. Answer the person, and close the record with the date and the audit action id that proves it.

## 4. Backups

Erased or rectified data remains in backups until they expire (DISASTER_RECOVERY.md § 3.2). After a restore to a
point before some requests were served:
- **closures** must be replayed: the restored `audit_event` does not have them, so keep the list from the support
  records (§ 3, account id and date) and close those accounts again;
- **rectifications** cannot be replayed from the audit trail, which deliberately stores the field names, not the
  values: ask the people listed in the support records, or in the pre-restore `auth.profile.updated` events, to
  correct their details again.
