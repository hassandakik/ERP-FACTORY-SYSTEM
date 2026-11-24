# Universal Excel Report Builder — Phase 6 template management

Date: 2026-11-24. Feature branch only. No production deployment, database migration, or confidential workbook committed.

## Implemented

- Strict shared template and command schemas: versioned worksheet definitions, stable keys, section anchors, source bindings and period policies. Blank templates, draft imported references, labels, simple bound tables and unmapped placeholders. Unknown keys are rejected; future formatting, formulas, import details and account groups extend this schema in their phases.
- Backend create, save draft, duplicate, restore historical version as new draft, publish, rename, retention update, archive/unarchive, paginated listing and version history, authorized version inspection.
- Each save creates a new numbered draft under an owner-company row lock. Expected latest version IDs detect conflicting edits; metadata changes require the expected updated timestamp. Published versions remain database-trigger protected. No destructive deletion or rollback that rewrites history.
- Duplicate copies definition and authorized same-company private source artifact reference, not schedules, recipients, manual values, report outputs or delivery history. Source artifact garbage collection must honor all references (Phase 21). Archived templates disable enabled schedules transactionally; unarchiving does not re-enable them. Later workers must lock/recheck archive state before claims and sends.
- Publication is disabled unless a trusted external validator is configured. Local readiness rejects empty worksheets, pending imports/mappings, invalid field references, unused bindings and out-of-bounds table starts. Validation happens outside the write lock; the same latest draft and permissions are checked again before publishing. No automatic schedule version updates.
- Strict active owner-company access, explicit permission grant, source selection authorization and artifact authorization; audit events record IDs/actions only, not definitions or financial values. All mutations are transactional. Metadata list permission must explicitly authorize visibility of all owner-company template metadata. Definitions are checked separately. Real principal/role/field permissions still require Phase 22 integration.
- Relative report date, month-to-date and year-to-date periods compile into the existing Phase 5 snapshot request. Fixed periods and current-state sources retain distinct semantics.

## Outstanding integration and certification

No HTTP route, UI, actual workbook import, storage adapter, external validator or scheduler is exposed in this phase. Phase 7 must sanitize uploaded workbook bytes and verify artifact integrity before setting reviewed state; Phase 8–10 extend layout/style/formula schema and enforce complete renderer compatibility. Phase 11–15 extend financial bindings; Phase 16–18 expose guarded UI/API, previews and validation; Phase 19 workers must reject drafts and archived templates and coordinate schedule changes under the parent lock. Phase 21 must retain artifacts referenced by any version and implement retention. Phase 22 must implement server-owned authorization and rechecks; Phase 23 must implement a real publish validation gate, including missing data and render/reconciliation tests. Phase 24 binds the actual private workbook. Phase 25–26 run all TypeScript/lint/build/CI and disposable PostgreSQL integration/concurrency tests. No claim of runtime certification.

Phase 6 core template service and contract implementation, with regression tests to be added in the next commit of this phase.
