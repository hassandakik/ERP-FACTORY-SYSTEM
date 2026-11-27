# Universal Excel Report Builder — Phase 5 snapshot and query infrastructure

Date: 2026-11-24. Feature branch only; no production deployment or business data changes.

## Implemented

- Shared, validated snapshot request with independent dataset keys, reporting date, timezone, company scope, per-source periods and aggregate budgets.
- All source reads use one PostgreSQL repeatable-read, read-only transaction. The database statement time records when capture began. No source is silently re-read in a different transaction, and no incomplete snapshot is returned.
- Source authorization occurs before the transaction. The existing tenant runtime scope remains required; maintenance and pinned offline transactions are rejected. Authorization callback remains server-owned and must enforce actual permissions in Phase 22.
- Deterministic keyset pages (250 rows with one lookahead) for operational records; explicit account ID lists use the canonical ledger engine in batches by company/kind. Duplicate join identities at page boundaries and missing required IDs fail closed.
- Identical normalized source requests are reused within a capture only. Every logical binding counts toward aggregate limits, including duplicates. No cross-user or cross-run cache.
- Initial limits: 64 datasets, 20 distinct companies, 256 logical company reads, 50,000 logical rows, 32 MiB serialized dataset bytes, 60-second capture budget, 15-second SQL statement timeout. PG18 transaction timeout is local to the transaction. Cancellation checked between reads; in-flight SQL is bounded by database timeouts, not forcibly cancelled by an AbortSignal.
- Dataset provenance includes source, company IDs, period, basis, row count, empty-company list, request SHA-256 and data SHA-256. Snapshot metadata includes capture time, reporting date/timezone, total sizes, dataset digests and its own digest; result objects are frozen. A digest is an integrity fingerprint, not a signature or proof of financial correctness.
- Calendar cutoff is distinct from MVCC capture time. Dated sources may use earlier ends per worksheet; current-state sources cannot claim historical reconstruction. Later posting of backdated entries can change a newly generated historical report. Exact past-state reconstruction and distributed/cloud-edge sync consistency are not claimed.
- Capture ends before Excel rendering, private storage or WhatsApp network I/O. The later run service must persist metadata and immutable artifact references, and must not use a fresh query when retrying delivery.

## Verification and handoff

Unit regression tests cover shared transaction, provenance, deduplication, scope authorization, date cutoffs, cancellation and aggregate limits. Additional paging tests cover boundaries and missing IDs. Tests are not executed in this phase per user decision to defer full CI. Final certification must include concurrent-writer PostgreSQL integration tests, timeout/cancellation behavior, query plans, byte/heap benchmarks, timezone edge cases, and run/artifact persistence. Limits are protective defaults, not measured production capacity. Row bytes are checked incrementally during paging and aggregate serialized dataset bytes are checked after each dataset. Byte budget measures serialized data, not exact heap or workbook size; enforce artifact size limits separately.

No schema changes, accounting writes or deployment. Phase 5 core capture implemented; future phases integrate template bindings, operational adapters, actual permission checks, persistence, validation and release gates.
