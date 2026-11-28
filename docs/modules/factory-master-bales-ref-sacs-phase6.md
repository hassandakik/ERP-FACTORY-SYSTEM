# Factory master bales / REF SAC — Phase 6 reports and valuation

## Physical stock
Factory Stock Query and Location Inventory have a separate independent-stock
section. The original ordinary bale counts, proforma/production allocations,
raw materials and other company types are not modified. Report per product
and location:
- Original master kg = remaining master kg + available sack kg + sold sack kg.
- Physical kg = remaining master kg + available sack kg.
- A voided unsold sack releases its allocation; a sold sack stays allocated.
- A reversed sale makes its sack available without changing allocated weight.

All quantities are exact decimal values. Current stock is not date-filtered
backwards. Category/location/product search scope the independent stock.
Existing location Excel downloads append an Independent Stock worksheet only
when stock exists. A dedicated workbook exports the current filtered stock,
REF SAC sales (where applicable), summary and valuation basis.

## Selling value and accounting
No supplier debt, inventory cost, raw material deduction or separate accounting
voucher is created for independent stock. Current Net Position selling mode
includes only known USD prices of unsold REF SACs in Stock In Hand, once.
Cost mode excludes their unknown cost; unallocated master kg is unpriced.
No margin or cost of goods sold is fabricated. Existing ordinary bale COGS
continues to use the existing recorded bale-cost basis.

Past-date Net Position deliberately does not substitute current REF SAC prices,
remaining weight or sold status. A historical limitation is disclosed for dates
when master stock was already recorded. Full historical event replay is not
implemented and is a release limitation.

## Sales and reconciliation
Stock Query displays completed/reversed REF SAC POS lines separately from
finalized customer orders. The date/customer filters apply to sales; container
selection excludes REF SAC sales because they have no container link. A mixed
POS sale is counted once for whole-sale evidence; REF SAC revenue is only the
selected REF SAC lines. Reversed sale revenue is excluded from completed totals.
The read-only reconciliation checks line totals and current sack links, the
BALE_SALE daybook entry, credit-customer debit/deposit rows and the existing
balanced FPOS-RCPT voucher's sales-income amount. Missing or inconsistent
evidence is marked Needs review, never silently repaired or posted again.
The report checks receipt revenue, not an independent audit of every cash,
deduction, COGS or ledger balance. Filters, tenant/location scope and price
visibility are applied server-side, with export permissions declared in the
route manifests. Both stock groups and sales are bounded to 5,000 per report;
narrow filters on overflow.

## Verification
Pure decimal/report calculations have focused tests. The database test creates
a synthetic company in a rollback-only transaction and calls the real receipt
posting/reversal helpers to exercise cash, credit, mixed lines, a void, report
filters, redaction and mismatch detection. This is not a full POS browser test.
The full repository CI, migrations 0025/0026 authoritative PostgreSQL 18
manifest, real database regression and Excel/browser tests remain mandatory
release gates. Do not merge or deploy while they are unverified.
