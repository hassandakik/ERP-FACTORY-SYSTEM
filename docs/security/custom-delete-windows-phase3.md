# Custom user types — Phase 3 deletion windows

**Status: reviewed pilot, not production certification.** No new employee assignments, saved-type edits, database migrations or route registrations are required. No production records were used for testing.

## Admin workflow and policy

With verified business action restrictions and individual reviewed operation restrictions enabled, open the page action matrix. Check Delete for the desired page and enter an integer from 1 to JavaScript's maximum safe integer, or check Unlimited. One day means the current company calendar date; seven includes today and the preceding six days. Unlimited removes only the age limit. The checkbox off means no deletion for that operation. Turning it back on starts at one day unless another explicitly configured underlying grant exists. The advanced business actions section and the matrix edit the same persisted resource grant. No new competing field is introduced.

The five currently verified delete routes each have a unique page and resource; the shared exact-signature gate rejects unknown/fallback/ambiguous routes. A regression test enforces this one-to-one mapping so new operations cannot silently share a deletion window. If a resource needs multiple independent delete operations, first introduce independent verified action identities and a corresponding schema and authorization migration.

| Page | Registered delete signature | Date from locked record |
| --- | --- | --- |
| Parties / Suppliers | DELETE /api/suppliers/:id | created_at, company timezone |
| Parties / Customers | DELETE /api/customers/:id | created_at, company timezone |
| Stock / Items | DELETE /api/stock-items/:id | created_at, company timezone |
| Factory / Mix Optimizer | DELETE /api/factory/mix-batches/:id | batch_date |
| Factory / Sales / New | DELETE /api/factory/customer-orders/:id | order_date |

The existing company-scoped records are locked before the age check. The recheck also locks the company custom-type directory and membership using shared row locks in the same directory-then-membership order as administrator edits. A concurrent type edit can take effect before the authorization recheck, or wait until the authorized deletion transaction has completed; it cannot change the permission midway through that transaction. Existing role, page, company, financial posting, record state, dependency, original stock history and audit guards continue to apply. Explicit overrides for read/action restrictions remain deny-only. Existing unassigned personnel and legacy types keep their existing permissions.

## Coverage census and remaining work

The access manifest has 176 company-scoped DELETE registrations. A name-based conservative inventory of DELETE plus POST/PATCH/PUT paths mentioning delete, bulk-delete, remove, purge, destroy, void, cancel, reverse, reversal, archive, clear, reset, discard, unpost, unfinalize or restore found 242 registrations. This is a candidate inventory, not proof that every destructive operation uses one of these names or that every candidate is a business deletion (some are personal transport operations). The test enumerates the same candidates and verifies exact signature selection cannot authorize an unreviewed signature. Five delete operations are verified, not all 176 DELETE registrations. Other business mutations remain blocked by the opt-in verified-action policy unless independently reviewed; personal transport exemptions retain their existing ownership guards.

Remaining: review every other destructive operation including HTTP methods and names that do not identify the underlying effect; extend only where the record's authoritative date, company ownership, transactional locking, role/access semantics, financial and dependency safeguards, audit trail and UI behavior are independently proved. Bulk deletes and reversals require per-record checks and atomicity; cannot be delegated by reusing a single-record grant. Page and action pilots are not yet ready to enable universally. No automatic updates to production custom-type records.

HMD connector non-tool exclusion: no new endpoint, role, navigation, connector permission, or operation activation. These changes only edit the existing admin type grant and strengthen the existing server-side denial and transactional recheck.

The single-stock-item delete now supports independently masked prices and cost when the type explicitly selects the stock master page and verified deletion. The acknowledgement has no financial fields. The transaction locks the master, checks the saved deletion grant and company date, and refuses opening quantities or values, inventory records and canonical stock movements. This does not enable bulk deletion, create or edit without their required financial grants. Other users and saved legacy grants are not rewritten.
