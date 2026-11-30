# Factory master bales / REF SAC — Phase 5 POS

Scan a dedicated REF SAC barcode in the existing Factory POS search field,
or use its camera scanner on desktop/mobile. The server resolves the exact
sack at the active company/location, including its actual kilograms and
stored selling price. REF SACs appear as individual cart rows with quantity
one and fixed USD price; ordinary products remain normal grouped rows.
Several sacks (up to 100 per checkout) and ordinary bales may share one
cash or credit sale. The POS is online-only for REF SACs; local/offline
capture and replay are refused.

Checkout uses the existing durable Factory POS sale transaction, receipt
voucher, daybook, customer balance, deduction and ordinary-bale COGS
services. It locks all relevant master bales in stable order, validates
the price and exact stock identities, records a reference/weight snapshot
on each REF SAC line, and claims the sack using its sale ID. No ordinary
bale is selected for a REF SAC line and no independent stock cost is
fabricated. On reversal, the original sale is locked, its exact linked
sacks are verified and the existing financial reversal runs before their
sale links are cleared. A mixed-sale reversal also verifies the exact count
of restored ordinary bales and rolls back rather than guessing. Parent
allocated weight includes both available and
sold sacks; a sold sack does not return weight to the parent. Only voiding
an unsold sack restores the original weight allocation.

Direct editing of a sale containing REF SACs is deliberately refused:
reverse it and create a new sale. Sold sacks cannot be repriced, voided or
reprinted as available stock. The new migration adds the sale flag,
reference/weight snapshots and scoped current sale links, with database
guards for claim/release and sold/void state. Existing ordinary identifiers
are preserved. New or changed ordinary barcode/reference/product identifiers
cannot use the normalized numeric REF SAC namespace, and any historical
collision refuses lookup, printing or checkout.

Phase 6 must reconcile REF SAC selling/stock reports and accounting valuation
presentation, including distinguishing REF SAC POS lines from ordinary bale
counts and showing independent stock at its chosen valuation policy. This
phase does not assign costs or alter existing raw material/production balances.

Release gates remain outstanding: regenerate the complete schema manifest on
disposable PostgreSQL 18, run migration/CI/type/build checks, real POS cash and
credit transaction and reversal tests, scanner tests, report regressions and
permissions/offline certification. The ten new endpoints are declared in both central route manifests. REF SAC
lookup and checkout/reversal additionally require the Factory POS page grant.
The scanner and checkout share a gate to reject late responses after scope
switches, prevent checkout during lookup, and refuse scans during checkout.
This is a draft branch, not a production deployment.
