# Custom user types

Admins and Developers can create a type under Settings → Users & Permissions for the current company. Assign Normal Users after giving them company membership. Each membership can belong to one type. Save changes once for all members. Removing a member restores their earlier individual and role permissions, which may be broader. Review these before unassigning. Remove members and save before deleting an empty type.

A type supplies explicit values across the individual permission catalog. App access, location, factory page lists, noncatalog controls, and hard role checks remain separate. The assignment applies only while the membership is a Normal User. Returning the same membership to Normal User can reactivate the assignment. Recreating a deleted membership does not inherit the old membership ID.

The existing role-permissions GET and PUT handlers use the session company and reject mismatched company IDs for this editor. The company directory uses a namespaced system setting with row locking and revision checks. Assignment changes, the audit record and company session removal commit together. Caches on other processes expire at their configured TTL.

## Connector scope

Exclude this operation from HMD tools. It administers access to other users and requires interactive administrator review. No new route, connector operation, AI grant or navigation destination is introduced. The existing individual access catalog and refusal rules apply.

## Integration checks before release

Use disposable companies with an Admin and two Normal Users. Give one user separate membership in both companies. Verify that a shared grant and subsequent revocation change both users' menus and guarded requests only in the selected company after login. Check that concurrent stale edits, protected keys, other-company IDs and individual writes during assignment are refused. Verify session deletion, audit history, rollback on failed audit and restoration after unassignment.

## Expanded page and action controls (follow-up requirement)

The editor separates the existing catalog into Pages, modules and tabs and Actions, costs and exports. This is a presentation change only; it does not introduce delete or date-window enforcement. Do not represent the current catalog as an exhaustive list of independently guarded pages.

The target is a company-scoped shared type editor with a searchable list of every business page (including ERP, Factory, POS/Retail, Properties and company-specific pages), followed by action rules. Reuse the audited page inventory in `shared/permissions-v2-page-catalog.json` as the starting point, verify it against registered routes and navigation, and display unavailable/protected pages as such. There must be no silent page omissions. Retain existing company membership, app, location, factory and hard-role boundaries.

Required action controls: view costs, create, edit, delete, reverse/void, approve/finalize, export/print, and other supported actions. Allow global disable and explicit per-resource exceptions; show which pages share the resource. A deletion rule applies to the business record wherever it is accessible (for example from Accounts, Daybook or voucher details), not to a client-reported origin page. Destructive POST operations and bulk operations must be independently classified and guarded. Existing period locks, approval rules, individual restrictions and accounting invariants must be preserved.

The owner confirmed a per-page deletion window of 1 day through unlimited days. The proposed calendar interpretation is inclusive: 1 means the current company business date, 7 means that date and the previous six calendar dates. Unlimited removes this additional record-age restriction, but does not bypass other guards. Resolve the relevant date from the persisted, tenant-scoped record; never use a client-supplied date to authorize a delete. A missing/invalid record date or a future record must fail closed for time-limited permission. Use the appropriate business timezone and evaluate the rule again within the transaction if relevant fields can change concurrently. The pure evaluator in `shared/customDeleteWindow.ts` accepts already-resolved calendar dates; endpoint integration and authoritative date resolution remain required.

Implementation and acceptance gates before exposing new action switches:

- [ ] Map every registered business page to the actual authorized read API and navigation guard. Document shared resources and protected pages.
- [ ] Inventory every destructive and state-changing endpoint, including indirect deletion, bulk requests, reversals and voids. Expand the reviewed route/action mapping; classify newly added routes by default.
- [ ] Store/version strict company-scoped action policies, validate the resource/action combination, and integrate into the existing shared type assignment, edit and audit paths.
- [ ] Enforce custom action denials independently of the optional V2 rollout switch. Unknown mutation routes must not bypass the policy; preserve necessary authentication and nonbusiness infrastructure operations.
- [ ] For time-limited deletion, implement per-resource authoritative record-date resolution, tenant isolation and transactional enforcement. Validate all items in bulk requests before applying any mutation.
- [ ] Use the same effective policy for the frontend's buttons, keyboard paths, direct links, exports and API responses. Cost restriction must cover API payloads, reports and exports, not just hidden columns.
- [ ] Verify with two disposable users assigned to the same type plus a separate disposable company. Test allowed/denied pages, direct API requests, shared resource paths, dates around the cutoff, bulk and alternate HTTP-method bypasses, revocation, session/cache invalidation, and existing employee behavior. Never test using a real employee's permission assignment.
- [ ] Require successful release certification and verify the actual deployed commit before production sign-off.

### Implemented restricted-action increment

- `factoryPages` is an optional shared Factory page restriction using the canonical Factory registry. Both the Factory access boundary and the access bootstrap response intersect it with individual restrictions. An explicit empty list denies Factory pages; it never means full access.
- `businessActions` is an optional strict allowlist. Absent means existing behavior; explicitly empty blocks business mutations. The central manifest boundary checks the bound company and registered route signature, independently of V2 activation. Unreviewed writes (including offline mutation replay and bulk/reversal entry points) are refused for opted-in types. Transport/session lifecycle exemptions remain those of the existing View Only policy.
- Existing handler-verified creates reuse their existing request-shape and page guards for strict custom types. Mix batch and unfinalized Factory customer-order deletions have transactional, locked-record date checks using the configured company business date. An arbitrary client date cannot expand that window.
- No custom rule overrides a protected role, existing hard business restriction, or company scope. The editor exposes only supported actions, with an explicit warning that coverage remains limited. Existing types without the optional fields are unchanged.

Full independent page coverage (particularly all ERP subpages, Retail, Properties and supplier partner), comprehensive server-side cost redaction, all edit/delete/export/reversal/finalization routes and date resolution for remaining record types are **not yet certified**. Do not treat this increment as production-ready for general employee use or enable strict action mode on real users until these gaps and the integration tests are closed. The existing reviewed non-tool exclusion applies to this access administration UI; no connector grant, new route or AI operation is added.

### Centralized type editor and reviewed party controls

New and preset types start with explicit empty action and Factory page lists; presets grant only named existing page/module keys, never sensitive fields, exports, mutation permissions, or employees. Duplicates preserve policy, not assignments. Bulk operations apply to visible supported keys, preserve hidden selections and retain existing deletion windows. The preview is configuration evidence, not employee impersonation. The company-specific admin directory exposes the most recent 50 matching custom-type audit records.

Supplier and customer metadata edits use exact manifest signatures, require the associated ERP page grant, and refuse fields that can change opening balances, active status, ledger linkage or deletion status. Customer and supplier deletions require an explicit page and deletion grant and resolve the original creation timestamp under a company-scoped lock in the existing transaction, using the company business timezone. Existing account and lifecycle policies continue to apply. Factory loading-note edit uses its existing page and metadata-only route. No user assignment or existing type is automatically modified.

These authorization administration operations remain a reviewed non-tool exclusion for the HMD connector; no connector access grant or new operation is exposed. The remaining unreviewed business routes fail closed for opted-in strict types. Full per-page access for ancillary and shared readers, field-level API costs, and every other business action is not certified. Do not present the preview or presets as complete authorization proof.

### Follow-up: opt-in data-read pilot and stock master controls

The optional `strictDataReads: true` setting is deliberately not added to saved types or presets. It requires an explicit strict business-action allowlist. The existing company-bound manifest stage checks exact reviewed read signatures; unknown or fallback signatures are denied. Reviewed shell reads retain their current guards. Stock identity and taxonomy reads use their existing metadata-only contracts; full stock master data requires cost, inventory-value and selling-price grants. Supplier/customer balance-bearing reads require the corresponding page and balance grant. Other company-bound routes, including exports and reports, are refused in this pilot rather than returning incompletely redacted data. Raw mutation responses also require the necessary financial grants; unreviewed resource writes are refused when this pilot is enabled. The pilot does not cover routes outside the company-bound manifest stage, does not guarantee whole-page usability, and does not constitute comprehensive field-level redaction.

Stock master metadata edits allow only code, name and unit of measure. They cannot change costs, prices, status, classification or opening balances. Stock master deletion requires the stock-items page and an explicit deletion grant. The target row is company-scoped and locked in the existing deletion transaction; its persisted creation date is converted to the company business timezone. Delegated deletions of masters with inventory or canonical movement history are refused. No legacy role or employee assignment is migrated or changed.

The strict read pilot and administrative controls are a reviewed non-tool exclusion; no HMD connector route, navigation destination, capability or permission is added. The pinned connector's route, access, page, navigation and permission source blobs are unchanged by these changes. Do not mark the remaining 1,200+ company-scoped read declarations and unverified mutations as supported merely because the pilot blocks them. Certification requires actual independent page access, correct safe responses without financial data, and end-to-end permitted workflows for every selected resource, not just refusals.

The type editor also permits an administrator to compare a selected member's saved effective catalog access (from the existing company-scoped individual-access GET endpoint) against the current draft. The comparison verifies the returned user and company before displaying it and never invokes a write. It is not a live impersonation or a full effective simulation of location rules, noncatalog permissions, route-specific guards or unsaved assignments.

### Phase 6 regression and offline boundary

Strict custom data-read policies are online-only. The company-bound access gate suppresses both offline response-scope headers, including on otherwise permitted core reads. The existing authenticated, no-store session-company response includes an additive `offlineReadRestricted: true` marker only for a canonical strict assignment in the selected company. Failed assignment verification cannot renew an offline identity. Online identity verification and unlocked-vault revalidation reject the marker and remove the affected company's prepared snapshots, grant and cold-start ticket. Legacy identity responses retain their original shape and eligibility. A device already disconnected before the restriction cannot receive revocation until it reconnects; the previously sealed cold-start ticket remains bounded by its existing expiry (24 hours). Do not promise instant revocation of data already downloaded or copied to a disconnected device.

Isolated regression coverage checks shared custom permissions, page and financial refusals, scoped records, action/deletion rules, previously prepared offline data, and unchanged legacy eligibility. The manifest regression asserts that unreviewed company-bound GET/HEAD signatures fail closed; this is policy classification evidence, not proof that every requested page is usable or that every handler has been reviewed. The session-company marker is internal offline authorization metadata, not a new HMD connector operation or grant.

Release remains gated on full page/API and business-action coverage, the zero-error full test-project typecheck, all required PR checks at the exact head, independent review/merge, and exact-main certification before Render deployment. Do not change live employee assignments while exercising these checks.
