# Stock Transfer Order charges

On a new Stock Transfer Order, add each transport, loading, or other capitalizable
charge with the company's Inventory control account and the liability account
to be paid later. Enter the original currency and, for non-USD, the historical
USD value of one unit of currency. The posting is in USD; the audit records each
original amount, rate, and converted amount separately.

The preview uses current stock values. Finalization recomputes the costs from
locked inventory. It removes the original value from each source, adds the
same value plus the allocated charge to the destination, and posts a linked
Journal (debit Inventory; credit each creditor). Every charge cent is allocated
once, in stable source/item order. Dated stock valuation includes the added value
only at the destination. No cash moves until a separate Payment voucher is
posted against the liability. A partial payment does not change stock cost.

Choose the Inventory account and active, postable liability accounts in the
same company. Only an authorized company-privileged user with inventory and
voucher posting rights can finalize. Charged orders are online, bale-only,
new orders with no source or destination shortages. Turn **Optional** on and
save to store a charged draft on the ERP without moving stock or posting a
journal. Reopen the draft, review its charge lines, then turn **Optional** off
and save to finalize. Both the stock movement and the charge journal use the
original order date, even if someone finalizes the draft in a later month. The
original period must still be open; if closed, finalization refuses and the
draft and books remain unchanged. The system never moves the entry silently to
the next open period. An incomplete local draft can still be restored.

For posted orders, edit charges on the Stock Transfer Order screen. A
correction updates destination valuation and posts only the change to Inventory
and creditors, preserving the original voucher and journal. To cancel the
whole movement, use **Reverse charged order**. Reversal returns the original
quantity and value to each source, takes the landed value out of the destination,
and reverses the full charge journal without reversing any payments. For example,
after posting $7.00 and paying $2.50, reversal leaves a $2.50 debit balance on
the creditor account, assuming no other balance. The original $2.50 cash
outflow stays posted. Recovering or applying that balance requires a separate
settlement; the reversal does not move cash.

The workflow refuses stale revisions, closed periods, shortages, and corrections
when destination stock has changed since the last reviewed posting. In
particular, it does not recalculate historical sales after the fact. Existing
uncharged transfers and historical vouchers remain unchanged. The ordinary
voucher edit/delete/reversal paths cannot change one half of a charged order.

The new request field is interactive ERP-only. It is not granted to the HMD
Connector, offline replay, POS or WhatsApp approvals. The existing connector
audit pin is unchanged: a future binding would need an independent finance
permission, approved request identity, and cross-company and rollback tests.

## Migration release order

Stock Transfer Orders PR #4096 uses `0093_stock_transfer_charge_posting`
and `0094_stock_transfer_charge_lifecycle`. The release base ends at `0092`.
Factory Attendance PR #3880 independently uses the same two numbers. Do not
put both pairs on main under those numbers or deploy either branch's conflicting
migration chain to a shared database.

Use this order if Stock Transfer Orders merges first:

1. Keep the registered stock-transfer migrations at `0093` and `0094`.
2. Synchronize Attendance with the actual main head. Only if its original
   migrations have not been applied to the target, give its two pending
   migrations the next free numbers (rehearsed as `0095` and `0096`).
3. Register the final pending IDs and checksums, regenerate the combined schema
   manifest on a disposable database, and verify fresh installation and upgrade
   from the actual main chain before merging Attendance.

If Attendance merges first, preserve its applied IDs and instead move the
still-pending Stock Transfer pair to the next two free numbers after main. Check
the target migration history before making any numbering decision. Never edit or
renumber an applied migration, modify its stored checksum, or bypass the registry.

Disposable PostgreSQL 18.7 verification against main `b0ed1a07` and Attendance
head `11978ca8`: the fresh 94-migration Stock Transfer schema matched the checked-in
manifest, and upgrading from main's 92 migrations had zero missing, changed, or
extra catalog objects. A fresh combined install and both sequential upgrade
orders, using temporary renumbering of the second pair only, all recorded 96
migrations and produced the same 12,343-object catalog. Reapplying the
Stock-first combined history was a no-op. No Attendance branch, shared database,
or production migration history was changed during these rehearsals.

## Accounting acceptance cases

The PostgreSQL regression suite posts a $7.00 charge, pays $2.50, reverses the
transfer, and replays that reversal. It verifies the $2.50 creditor debit,
unchanged original payment and cash credit, balanced charge reversal, exact
stock restoration, and no new ledger or stock evidence on replay. It also
finalizes a December draft in January against an open period at the live
inventory cost, verifies the December journal and dated inventory value, and
confirms the same request is rejected atomically if December is closed.
