# Factory Master Bales — Phase 2 management

The new **Master Bales & REF SACs** tab is embedded in Factory Mode → Bale Explorer.
It creates independent stock using an existing active Factory product and location,
exact positive kilograms (3 decimals), editable business date, optional notes
and the database-generated reference. Search, product/location filters, date range
and 50-row server pagination are available. Remaining kg is calculated from the
non-voided child weights; the UI never writes remaining kg.

The tab is provisionally restricted to Admin, Owner and Developer; canonical active
company permissions and any assigned location are enforced on the server. POS
view-only permissions forbid mutations. A stale selected company is rejected.
Creation and date/notes edits use the existing transactional audit service.
The original product, location and weight cannot be edited; there is no hard-delete
operation, and no change to normal factory inventory or accounting. The next phase
will supply REF SAC generation. Offline creation remains unsupported.

## Verification

Run the dedicated Vitest contract test, type checking, frontend build, existing
security/route suites and PostgreSQL 18 migration tests. The Phase 1 manifest
regeneration and verified CI remain mandatory release gates. This is not a
production deployment.
