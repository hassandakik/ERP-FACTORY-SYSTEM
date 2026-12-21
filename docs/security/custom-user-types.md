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
