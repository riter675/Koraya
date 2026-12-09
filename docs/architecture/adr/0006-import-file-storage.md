# ADR-0006 Import files stored in PostgreSQL

**Context.** Uploaded statements must be kept for audit and retried on failure. Object storage (S3/MinIO) adds an
external dependency and a second consistency domain (file written, transaction rolled back).

**Decision.** Store the original file in `import_file.content` (`bytea`) in the same transaction as the `import_job`,
bounded at 10 MB (multipart limit and service check). The SHA-256 of the file is stored and unique per account so the
same file cannot be imported twice. Files are processed by an outbox handler, not in the HTTP request.

**Consequences.** Simple and transactional. Database size grows with imports; a retention job that purges file
contents after the legal retention period (and keeps the hash) is required before production. Above roughly
tens of GB of files, move content to object storage keeping the hash and metadata in PostgreSQL.

Malware scanning: the `FileScanner` port exists; the only implementation today is `NotConfiguredFileScanner`, which
records `NOT_SCANNED`. ClamAV integration is Phase 10.
