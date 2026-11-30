# HADI L'SHI — unlink rentals without changing balances

## Owner requirement (2026-11-30)
Remove the shared relationship; retain the exact existing statement in both companies. Each company must be able to record its own future payments. No deduction, balancing voucher, cash movement, income/expense adjustment or historical voucher repost is requested.

## Why a direct unlink or ordinary clone is unsafe
- The ERP page reads another company's contract, monthly ledger and payment history via linked_company_id. Removing that ID removes the existing reference from HADI.
- The statement aggregates payments by contract; the actual payment vouchers remain company-owned. Cloning posted payment rows would create duplicate payment evidence; copying foreign voucher IDs into a HADI-owned record would violate accounting ownership.
- Historical HADI rent payable and expense have already been repaired in original vouchers. See the November 10 HADI linked-rent accounting protection documentation. A landlord receipt is not itself a tenant payable settlement.

## Read-only preflight
The existing authorized HADI linked-rent-control endpoint accepts includeUnlinkPreview=1 for the reviewed plan and includeUnlinkEvidence=1 for the diagnostic inventory. The preview checks the active linked contracts, recorded month amounts, original payment ownership, payment groups, voucher references, outstanding/credit, guarantees, scheduled items and destination unit-number conflicts. It never modifies either company and never asserts that an operational statement proves the accounting balance.

## Required implementation and acceptance gates
1. Design an immutable historical statement baseline per company, preserving original payment dates, month allocations, notes, guarantees and documents. The opposite company's historical payments are read-only evidence, not new posted cash/payment transactions.
2. Keep original payment and voucher IDs and ownership; map actual payment rows to the corresponding company-local rental only where every downstream consumer, scheduled group and intercompany reference stays valid. No copied voucher or live duplicate payment.
3. Reconcile historic paid/unpaid months to each company's actual journals (including HADI accrued payable, expense and prepaid accounts). Do not infer a settlement from a Properties receipt. Resolve any disagreement without automatic adjustments.
4. In a single authorized, audited, idempotent transaction, create the HADI unit and contract, preserve all historical data, remove the source link, and verify both unchanged as-of statements and unchanged original accounting journals. Refuse stale preview, concurrent payment, duplicate unit, unresolved scheduled/guarantee or unmatched historical accounting evidence.
5. Update statement totals/export, payment allocation, payment deletion protection, rent recognition, reconciliations and document access to use the frozen history correctly without duplicating GL evidence. Both companies must post and allocate subsequent payments independently.
6. Test in staging with a copy of representative historical data, compare before/after statements and ledger totals, test independent payments on both sides and scheduler idempotency. Existing HADI November protections must continue to work.
   
## Candidate implementation
The HADI Shops header offers Unlink & Keep History for the five reviewed contracts (2, 7, 8, 29 and 30). The server requires authorized roles on both companies and a fresh SHA-256 plan hash. A single transaction creates independent HADI shop contracts with non-posting HISTORICAL payment records, retains original source rows and vouchers, and clears the source links. It refuses changed, unsupported or unreconciled source history. Future allocations use historical settlement capacity without creating duplicate cash postings.

Read-only production inspection on 2026-11-30 found 51 monthly rows and 46 payment allocations: expected USD 186,000, paid USD 168,000, outstanding USD 18,000; recurring rent USD 18,000/month. The November HADI accrual journal already contains the USD 18,000 payable. Twenty-six historical ERP allocations have source-company IDs but original HADI vouchers, and are explicitly matched by exact identity. Other historical receipts retain Properties ownership. No production data was changed.

## Release gate
This branch is a candidate, not a production-verified migration. Verify the build, route/security manifests and unit tests; perform an end-to-end staging transaction with the reviewed data and independent subsequent payments in each company. Compare statements and accounting journal balances before and after, including the existing unrelated reconciliation difference. Do not merge or execute the unlink until those checks pass. No historical journals should be repaired as part of this operation.
