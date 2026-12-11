# Online Retail sack lifecycle — Phase 1

Status: source implementation committed; **database integration verification pending**.
No runtime endpoints, live registrations, inventory movements, supplier balances,
production schema changes or deployment were made in Phase 1.

## Persistence design

The authoritative migrated schema already contains retail_stock_operations, with
primary key, company and actor foreign keys, JSONB metadata, and the database
unique index retail_stock_operations_company_idempotency_unique
(company_id, idempotency_key). The actual branch catalog manifest was inspected.
Operation type is a free varchar(40); no migration is required for these records.
The table itself does not currently have RLS. The transaction service requires
an independently authorized two-company request context, administrative membership
in both companies, and explicit company predicates. No public routes are added.
Full RLS/authorization and deletion/reset coverage remain activation gates.

| Record type | Owner | Unique key | Meaning |
| --- | --- | --- | --- |
| sack_factory_pair | Factory | retail-sack-pair:{factoryId}:{customerId} | Explicitly approved customer-to-Retail-company-and-supplier relationship |
| sack_factory_claim | Factory | retail-sack-source:{factoryId}:{baleId} | One claim on the original physical bale across every destination and financial revision |
| sack_source_reservation | Retail | Same canonical source key | Reciprocal receiving identity linked to the Factory claim, no accounting effects |

Mapping and receipt evidence are validated with strict typed schemas. Reservation
records contain factory/destination company IDs, customer and supplier IDs,
receiving location, order, dispatch, financial ID and revision, original bale
ID/reference, scan ID, SHA-256 source fingerprint, frozen USD goods price, mapping
ID and reciprocal record ID. Neither mutable names nor current catalogue prices
are used to establish identity.

## Services

- factoryRetailSackPair.ts: explicit mapping, authenticated membership and company
  ownership, supplier/customer and receiving location validity.
- readFactorySackSourceTx.ts: immutable posted Factory financial source, matching
  live vouchers and frozen bale price.
- reserveFactorySackSourceTx.ts: one transaction for source claim and destination
  reservation, exact replay and conflict refusal.
- retailSackSourceIdentity.mjs / .d.mts: stable physical key and replay contract.
- hasRetailSackClaimTx.ts: original trip export/reversal guard under the existing
  order/dispatch/financial locks. Existing ERP PO export blocks new reservations;
  a reserved trip cannot also be exported wholesale or ordinarily reversed.
- ensureFirstRetailSupplierOpeningTx.ts: inert source reservation is not historical
  financial activity and must not prevent opening an unused Retail company's stock.

## Follow-up hardening

Factory source reservation and ordinary supplier receipts now acquire the same
Retail company advisory lock. A previously received matching physical reference
blocks reservation; a reserved reference blocks ordinary supplier imports and
the external pending receipt service. Matching is case-insensitive and scoped
to the receiving company. Legacy imports with no physical reference cannot
be matched and remain outside this guarantee. New regression cases cover both
directions and revoked administrative membership.

## Deliberate boundaries

Phase 1 targets financially posted or consolidated closed Factory dispatch trips.
Other dispatch paths and pre-financial receipts are not verified or implemented.
This is an internal USD Factory/Retail mapping. Supplier payable linkage, allocation
of trip-level charges and discounts, mirrored payment and correction handling are
Phase 8 work. The price is the frozen goods price, not a promise that the supplier
already has a corresponding payable. Phase 2 must consume the reciprocal reservation
and validate the linked posting exactly once, not call the ordinary external
supplier import independently. No route is enabled before those guarantees exist.
Existing external supplier receipt and normal Factory dispatch behaviors are not
replaced. The Phase 1 reservation is not a stock receipt.

## Verification

Executed locally against exact committed Git blob contents:
```
node --test tests/retail-sack-source-identity.node.test.mjs
# 2 tests passed, 0 failed
```
Blob hashes: source 20131e06bbe02c3f405326a565cd80b7fa78fa68; test
2e30887d9ffacd6e11f4095a7c5edcbe7989773d.

Committed but not executed:
tests/retail-sack-source-linkage-db.test.ts (real rolled-back dispatch fixture,
mapping, authorization, stale fingerprint, same-bale replay, changed location,
reciprocal claim, zero Retail vouchers/inventory, and Factory reversal refusal).

Before marking Phase 1 verified: run that integration test with repository
dependencies and disposable PostgreSQL, check TypeScript, test simultaneous
claims against the database uniqueness constraint, test cross-company
denial, and run existing Factory dispatch/PO export regressions. Confirm that
any future source-claim mutation/release is a controlled, audited operation.
No production DB should be used. Phase 2 is not started in this pass.

Follow-up verification: the two committed Node identity tests were re-executed
with matching Git blob hashes and passed. GitHub Actions run 47113191356
ended in startup_failure with zero jobs; retry returned HTTP 403. The expanded
real database fixture remains unexecuted. No full typecheck or database acceptance
is claimed.
