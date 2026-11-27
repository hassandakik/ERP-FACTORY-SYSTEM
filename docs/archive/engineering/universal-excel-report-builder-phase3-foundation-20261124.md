# Universal Excel Report Builder — Phase 3 database foundation

Date: 2026-11-24. Dedicated branch: feature/universal-excel-report-builder.

## Implementation

Migration 0016 adds 15 report-only, company-scoped tables. All primary keys and report-to-report foreign keys include the owning company. Every report table has ENABLE/FORCE RLS using the existing ERP company scope function. No existing financial or inventory table is changed. Schedules and recipients are disabled by default. No files, secrets, recipient details or customer values are seeded.

- Templates and versioned definitions: worksheets, sections, layout, formulas, bindings and formatting are represented as a versioned JSON document, rather than mutable relational fragments that could break published versions. Draft schema validation and publishing APIs are later phases. A database trigger prevents modifications or deletion of published versions.
- Private artifact metadata: storage key, checksum, size, filename and retention; no public URL or binary data. Durable object storage implementation is later.
- Saved account groups and typed, company-qualified account references. Polymorphic source-account existence, account kind, source company permission and linked-party deduplication are validated by the later data adapters, not inferred from names. Group membership must be captured in a run snapshot.
- Manual report inputs: immutable revisions, effective/expiry dates and reasons. No ledger writes.
- Schedules: pinned template version, owning principal, time zone, recurrence and disabled-by-default state. The next-run field supports the future scheduler. A scheduled run is unique by owner company, schedule and exact instant.
- Runs, source scope metadata and validation records: explicit reporting cutoff, version, status, claim lease and artifact pointer. A validated run needs an artifact. Authorization against each source company, consistency of the cutoff, immutable artifact selection and all required validation checks are service-layer gates in later phases.
- Recipient allowlist, schedule-recipient links, delivery status, claims, individual attempts and uncertain outcomes. Delivery is not activated by this migration.
- Append-only audit event history. Actor identifiers are preserved as text so account deletion cannot erase report provenance.

RLS protects the owning company; it does not alone authorize access to every source company represented inside a template or archived file. Future API and background worker must recheck all source scopes before reading, generating, downloading, sending or resending. No unrestricted maintenance scope for user report generation. Restricted service grants, safe object-storage keys, file size limits, artifact kind checks, recipient eligibility and transactional transition guards must be implemented before exposing the feature.

## Verification

The schema and Drizzle declarations were authored together. A candidate catalog manifest has been derived from the repository's existing PostgreSQL catalog format. It is not a live catalog snapshot: regenerate and compare using the repository's `npm run db:manifest` on disposable PostgreSQL 18 before acceptance. No baseline manifest change, no production migration, no claim that CI is green.

Database acceptance requires full numbered migration apply, generated catalog equivalence, typed schema checks, and synthetic tests for same-company relations, RLS, published-version/history immutability, duplicate schedule occurrences and delivery attempts. Do not merge while these are unverified.

Phase 1 and 2 audits are recorded. Phase 3 implementation is present but awaits executable certification. Phases 4–26 remain pending.
