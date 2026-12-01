# Unification Phase 6 — Cross-module certification

Date: 2026-11-23  
Branch: `feature/unification-phase1-security-parity-20261123`  
PR: #3414 (draft)  
Status: **CERTIFICATION OPEN — NOT RELEASE-READY**

## Purpose

Prove that the same customer, supplier, stock, voucher, dispatch, Retail and document operations behave correctly across ERP, Factory, POS/Retail, Properties and offline replay, *without* changing posting, valuation, stock, tenant isolation or permission semantics. Phase 6 is the final verification phase of this particular six-phase unification roadmap, **not** automatic permission to merge or deploy.

## Executable source inventory

`scripts/unification-phase6-certification.json` enumerates seven independent certification domains, their authoritative source files, existing tests and required runtime checks:

1. Tenant isolation and access permissions.
2. Customers/suppliers, company ownership, historical ledgers and PC offline replay.
3. Voucher/ledger/daybook reconciliation and FX/closed period.
4. Stock movement and transfer replay, idempotency and negative-stock policy.
5. Factory dispatch trip charges, reopened dispatch, offload and Tracking/Daybook lifecycle.
6. Retail sale, return and full filtered export.
7. POS server receipt PDF and Factory V5 Excel workbook.

`scripts/verify-unification-phase6.mjs` validates paths, required policy flags and the completeness of the source/test inventory without connecting to a database. It reports `SOURCE_MATRIX_PASS_ONLY`, which **must never be treated as full certification**.

To request a final evidence check:

```bash
node scripts/verify-unification-phase6.mjs --certify artifacts/unification-phase6-evidence.json --sha <exact-40-char-feature-head-sha>
```

The verifier *fails closed* unless the evidence is for the exact SHA and branch and independently passes CI, disposable-database and browser checks for every domain, each with an HTTPS proof reference. It checks the declared evidence **shape and links, not cryptographic authenticity**; human review must confirm the links actually correspond to the stated test runs and cover the required cases. This is not a shortcut around GitHub's required checks.

`tests/unification-phase6-certification.test.ts` verifies the fail-closed policy and rejects incomplete or wrong-commit evidence.

## Required scenarios before sign-off

| Domain | Must be proven with executed evidence |
|---|---|
| Tenant/roles | Switch companies repeatedly; no stale access or cross-company records, role-restricted write denied online and replay |
| Parties | Live/offline create/edit/delete; actor audit and company ledger ownership; rejected stale/conflicting changes leave no writes |
| Accounting | Ledger debit/credit equal; posted versus optional/cancelled vouchers; Daybook mirrors, Credit Notes, retained historical FX, closed periods |
| Stock | Dispatch, offload and transfer quantities reconcile across Stock, Tracking, Daybook; conflicting/replayed transfer does not post twice |
| Factory trips | Charges route to selected ledgers; reopened dispatch can be edited and re-finalized without duplicate invoices/vouchers |
| Retail | Sale/return/cancel stock conservation, customer isolation, duplicate request refusal; complete CSV export under large filters |
| Documents | One source for POS PDF across surfaces; correct currencies and protected cost fields; Excel full filtered rows/negative styling/amount totals |

## Evidence and limits

- Existing tests are *coverage candidates*, not proof they cover every case above. Extend tests when a required case is absent.
- Some existing suites use disposable Postgres databases, and browser-side visual comparison needs an actual browser with appropriate test fixtures. Do not point these checks at production.
- A passing source inventory does not establish that a particular operation's accounting, quantity, access or historical valuation is correct.
- Verify all tests, TypeScript, lint, format, security, builds and E2E on the **same exact final commit**. Check GitHub PR branch compatibility with latest main before accepting.
- There must be no unresolved findings from Phases 1–5. Their work and CI are shared on the same branch and can still change its head.

## Current result

The Phase 6 source matrix, verifier and fail-closed contract test have been authored and committed. A targeted source inspection confirmed the named test files exist; one standalone Retail test was correctly accommodated. No Phase 6 disposable-DB/browser execution or cross-module reconciliation evidence is claimed in this record. GitHub Actions had no completed runs returned for the current final head at the time of review.

**Decision: NO-GO.** Keep PR #3414 draft; do not merge main, deploy Render or mutate production.

### Integration verification on 2026-11-24

Feature commit `72eeaba74eb553812643108a2e5d31ac71cde652` incorporates main through `fba40c5680adf015d6d8ad86b4bf57acca9c03fc`. The production build passed. All 12 backend suites listed in the matrix passed against disposable PostgreSQL 18.7 (92 tests). Both document UI suites passed (6 tests). The business-journeys browser suite passed all nine steps, including period close/reopen, credit sale and receipt retries, trial balance and stock checks. These runs cover the matrix's named suites. They do not verify visual PDF/Excel output or every domain scenario above. The source census found 1,435 route and edge writes across 3,688 server files. Those are candidates for classification, not a count of defects.
