# Custom user types — Phase 5 saved employee access simulation

## Scope and usage

Settings → Users & Permissions → edit a custom type → select a member under the employee preview → Check saved employee API access. The administrator enters a concrete local API path and chooses GET, HEAD, POST, PUT, PATCH or DELETE. The result uses the employee's **saved** Normal User membership and assigned type in the administrator's current company; draft choices do not take effect until saved. The existing catalog comparison remains available for draft choices.

The simulator uses the real route manifest resolver (including literal route precedence, duplicate rules and HEAD resolution) and the same pure custom read/action decision functions as enforcement. It considers declared session/company role restrictions, required permission keys, explicit company mismatches and custom grants; it reports a selected deletion window and financial grant keys. It displays the stored ERP/Factory app flags, ERP page keys, effective Factory page-list intersection, custom route selections, location assignment, daybook edit days and membership delete flag. These are not additional grants.

Results deliberately distinguish:

- **Denied:** a checked route, role, company, permission or custom-stage rule refused the proposed request.
- **Conditional:** the evaluated gates did not refuse; this is NOT a successful request or authorization. There may be named policies, Factory pin/tab/app checks, V2 activation, record ownership, location, body/metadata validation, dates, posting locks, dependencies or business conditions that still refuse the request. Writes are evaluated at the grant stage with an empty hypothetical body, not a valid business record. Deletion dates are never supplied by a caller or simulated as if valid.
- **Not evaluated:** no saved custom type for the employee or the route lies outside the company-bound stage.

The simulated session is assumed to have the selected company and canonical role; there is no real session switching, impersonation, forwarding, arbitrary network request, target record read, mutation, token issuance or cacheable simulation response. Only concrete local API paths and the reviewed `companyId` and `profile=offline-pages` query alternatives are accepted. Other query details are not modeled. The existing administrator-only individual-access GET route handles the optional simulation view and refuses a person without membership in the session company; the browser also verifies the returned company, employee and request. A later administrator edit or access change requires a new check. The preview never substitutes for live authorization or production certification.

## Verification

Use rolled-back PostgreSQL fixtures and actual HTTP requests with disposable users, not real employee accounts. Compare simulated decisions against signed-in allowed and denied stock queries, restricted alternate response, forbidden edit, protected administrative endpoint, cross-company query and deletion-window refusal. Check two shared members, their different membership/app restrictions, shared revocation, unassigned and foreign members, invalid URL/method inputs, and unchanged directory/stock records after the simulation. UI tests assert a read-only request, no stale result after changing input, and rejection of a mismatched response.

Phase 5 adds a diagnostic, not a new permission bypass. Phase 1–4 are still reviewed pilots, not universal per-page/action/financial support. Real record-level and transaction conditions are deliberately conditional, and system-wide implementation/acceptance remains open. No production employees or records are modified. Final CI, main certification and exact-SHA deployment remain later release gates.

HMD connector reviewed non-tool exclusion: existing administrator-only read endpoint with a new optional diagnostic view; no route registration, tool activation, role elevation, navigation destination or business operation changes. No connector capability to simulate or impersonate employees is introduced.
