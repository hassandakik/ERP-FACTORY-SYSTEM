# Online Retail sack lifecycle — Phase 2

**Status: source implementation committed; full verification pending.**
Do not merge or deploy this feature branch. No production data, accounting,
configuration, or database schema was changed. Phase 3 was not started in this pass.

## Implemented

- Retail Inventory header: Sack Management dialog, exact Factory bale lookup,
  explicit customer/supplier mapping, receiving location, source reservation,
  external supplier draft, saved intake list with pagination, detail/reopen,
  and version-checked discard. Discarded intakes retain history.
- Factory lookup and mapping use the existing Phase 1 reservation service and
  independently verified administrative membership in both companies. A claimed
  or ERP-exported bale cannot be selected again. No names or prices alone establish identity.
- Draft persistence: idempotency key, company-owned supplier/location, frozen
  Factory goods cost, source references, receipt date, currency and rate.
  Factory reservation is available again after an unposted discard.
- Confirmation transaction: promotes the same intake ID to pending_sack and
  posts Dr pending sack inventory / Cr supplier through the central engine.
  No variant inventory or sellable stock is created. Retries replay the same
  operation and voucher; a stale version is refused.
- Separate feature switch RETAIL_SACK_CONFIRMATION_ENABLED defaults to off.
  Do not enable until the accounting and database acceptance tests have passed.
- Eight API routes and matching route/access manifest entries. Restrict to
  unrestricted Retail administrators with import permission. Cross-company
  scope is declared only for source search, reservation and confirmation.
- A new Retail company's automatic zero opening ignores inert intake drafts
  and source reservations; they are not financial history.

## Conservative accounting boundaries

Existing Factory receivable is never posted again. A Factory confirmation
requires the immutable live dispatch claim, exact frozen goods price, and
no unallocated prior supplier credit. Any previously credited source without
durable matching evidence is refused rather than credited twice. Trips with
billable charges or discounts require reviewed allocation and are refused for
now. Existing-payable reclassification/reuse and mirrored payments remain
Phase 8 integration work. The current external intake form is USD; the server
validates transaction currency and historical rate. A supplier already linked
through a Factory reservation cannot use the external confirmation path.

Confirmed pending receipts are ready for item registration, which is Phase 3.
No new item-entry, submission, offloading, sale or profitability interfaces
were activated during this pass.

## Verification evidence

Executed 41 static assertions against the committed source and manifest files:
both manifest counts (2558), eight registered route paths and exactly one rule
per route, canonical access manifest serialization, expected cross-company
scope, draft no-posting boundary, central journal use, absence of sellable
stock writes during confirmation, default-off activation switch, and explicit
Factory mapping and UI confirmation behavior.

These are static source assertions, not a TypeScript check, live route-stack
test, browser test, accounting test or database integration result.

Committed but not executed:
- tests/retail-sack-intake-db.test.ts: draft/reopen/replay/conflict/discard,
  reservation reuse, isolation, $200 pending asset and supplier credit,
  exactly one voucher, and no sellable stock.
- tests/retail-sack-source-linkage-db.test.ts: real posted Factory dispatch,
  source claim, duplicate refusal and confirmed pending receipt.

Required to mark Phase 2 fully verified: full checkout, typecheck, build,
route/access manifest gates, both rollback-only database tests, Factory
dispatch and existing Retail supplier-import regressions, and browser smoke
test. Existing-payable and charge cases must remain disabled or be reconciled
through a verified workflow. The previous GitHub Actions run failed at
startup and its retry was refused. Do not run these tests against production.
