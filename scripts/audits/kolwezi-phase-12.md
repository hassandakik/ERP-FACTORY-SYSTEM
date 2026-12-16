# Phase 12 · Kolwezi opening stock

Planning only. No release, live posting, company creation, or automatic resale is scheduled.

## Before the move

1. Select the Lubumbashi locations Kolwezi, Kolwezi 2 and Kolwezi Depot. Check the source IDs against the location names. Exclude the separate GC company. Use one multi-location order and preserve a separate row per location and item. The entire-location selector only covers one location.
2. Decide the cutoff, new ERP company, receiving warehouse and Hassan Trading supplier. Verify the active USD relationship, destination supplier and transit account, the Properties receivable and the authorized people at each stage. Confirm the Lubumbashi Goods Credit supplier on the source side. Do not migrate cash, account balances or open debts.
3. Refresh quantities, stored rates and total values at cutoff. Hold movement during the final comparison. Compare the complete set of positive location/item pairs with the draft, including new arrivals. Exclude negative quantities and report them separately. Review fractional bales and zero-quantity residuals without silently rounding or writing them off.
4. Require one active matching code or alias and unit at each receiving company. Resolve ambiguous or missing items with the owner. Compare totals by source location and by item using exact decimal amounts. Keep the live item list private.
5. Verify the deployed workflow, approved backup and recovery route, user permissions and final stock reconciliation before any live confirmation. Rehearse with refreshed data in an isolated database first.

## When authorized

- Save one draft. Check counts and values again before approval. If stock changed, refresh the draft. After a timeout check the existing order and retry the same operation identity.
- Confirm the source issue at carrying value. Reconcile supplier debit with Sold Stock credit and any separately approved charges. Verify zero source transfer profit and one Hassan Trading OTW PO. No local Properties inventory should appear.
- At the chosen time, manually resell at cost. Verify the single destination PO and the transit balance. Avoid a second import of the same PO. Confirm local charges once. Offload only on physical receipt.
- Compare final quantities, carrying values, voucher balances, supplier statements, transit and Net Position across the three companies. Reconcile any remaining source residuals separately. Record the order, revisions, vouchers, POs and receipt identifiers.
- If a discrepancy appears, stop at the last confirmed stage. Use authorized reversal or replacement before receipt. After receipt use the linked correction workflow and check downstream sales before further stock changes.
