# Custom user types — Phase 4 financial visibility

**Status: opt-in reviewed pilot; not system-wide production certification.** No migration or changes to existing employee or saved type records. Enable verified business actions, verified data reads and then "Mask financial fields on reviewed master data" on a new disposable custom type. Membership is company scoped. Existing field grants are the only field selection; absent masking retains previous behavior. Disabling strict reads or verified actions also disables masking.

## Reviewed response contracts

| Resource | Projected read signatures | Financial behavior |
| --- | --- | --- |
| Stock Items | GET /api/stock-items (both registrations; plain/vector and structured/paginated responses), GET /api/stock-items/:id | Explicit identity, taxonomy, quantities; opening rate/value visible only when both cost and inventory value grants are selected (otherwise quantity × rate/value can reveal either). Selling price independent. |
| Customers | GET /api/customers, GET /api/customers/:id | Explicit customer identity/contact; omit opening balance, balance side, linked ledger and statement note without customer balance grant. |
| Suppliers | GET /api/suppliers, GET /api/suppliers/:id | Explicit supplier identity/contact; omit opening balance without supplier balance grant; parent fallback disabled for masking callers. |
| Stock grade/category Excel template | GET /api/stock-items/export-grade-category-template | Exact reviewed export action and stock page, module, Excel and stock export permissions required. Selling-price column omitted entirely without selling-price grant; original template requires selling price in legacy mode. |

All projections are allowlists, not a recursive name-based scrubber; future schema columns do not enter these projected records automatically. The same projection applies to verified master create/edit responses when those responses are authorized; existing write restrictions still require financial grants and block other write signatures. No accounting amounts are transformed or changed; omitted values are not zero. Financial stats/transactions/statements retain their existing complete-field authorization rules. Profit, bank, accounts, bales, proformas, rentals and other unreviewed reports remain refused under strict read restrictions; a field grant by itself does not open these endpoints.

The scoped access read supplies the selected field keys; the Stock Items dialog uses a read-only projected detail variant, and a party with no balance permission sees a searchable metadata directory instead of zero balances or a statement/export menu. Only the stock template document is reviewed, and unreviewed operations remain disabled for the stock action pilot. UI masking is not a substitute for server authorization.

## Alternate representations and caching

The earlier stock list uses a second registered handler for online pages and an offline-pages response profile containing data not covered by the ordinary master-row projection. Both online registrations are tested; strict type requests for the offline-pages variant are now denied before the handler. Metadata column facets omit financial fields by the existing stock header contract. Strict read responses carry private/no-store and bypass the HTTP read microcache even if the same user/company/URL has an older unrestricted result. Admin type edits continue to retire affected sessions and invalidate permission caches. Existing previously downloaded files, prior offline snapshots, free-text names/notes or screenshots cannot be retroactively erased; offline/client persistence must be separately certified before enabling this broadly. Browser-local copying of already permitted data cannot be prevented.

## Remaining before universal readiness

This is six reviewed master signatures (seven registrations due to the duplicate stock list) and one reviewed document signature, not exhaustive coverage of reports or any of the 1,216 company-bound GET/HEAD registrations (plus five context-optional registrations). Audit each report, alternate payload/profile, joins and derived metrics (including profit/margin and accounting, Factory, Retail and Properties fields), printable and downloadable documents, offline snapshot authorization, client cache revocation, and write-response/error contracts before adding permission support. Do not authorize unreviewed operations solely because their names match permission keys. Maintain all posting and tenant safeguards. The phase is partial system-wide; no deployment is appropriate yet.

HMD connector reviewed non-tool exclusion: no new endpoints, method/path changes, role elevation, tool activation or changed route manifest. All new behavior is optional administrator configuration plus narrowing or explicit projection of existing reviewed data contracts. A connector operation cannot be enabled by this setting alone; static pinned evidence remains unchanged.
