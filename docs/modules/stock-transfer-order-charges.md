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
with no source or destination shortages. Turn **Optional** on and
save to store a charged draft on the ERP without moving stock or posting a
journal. Reopen the draft, review its charge lines, then turn **Optional** off
and save to finalize. Both the stock movement and the charge journal use the
original order date, even if someone finalizes the draft in a later month. The
original period must still be open; if closed, finalization refuses and the
draft and books remain unchanged. The system never moves the entry silently to
the next open period. An incomplete local draft can still be restored.

To add the first charge to an existing order, leave its date, destination and
lines unchanged and select **Update Voucher**. Posted orders must have exact
source values, an open original period and the transferred bales still on hand
without later outbound movements. The journal uses the original date and adds
only value to destination stock. Optional orders can remain drafts or finalize.
This interactive ERP-only action is excluded from the connector because it
requires review of the current order and stock before posting a liability.

To return a posted charged order to **Optional**, keep the date, destination and
items unchanged, turn on **Optional**, and confirm **Update Voucher**. This
returns the bales to their sources and removes the linked charge journals from
the accounts without a reversal voucher. The ERP retains the archived journals
for audit and leaves payments alone. The same transfer holds the draft charges.
Turn **Optional** off and save to move the bales and post the charges again.
This action requires the original periods to be open and the destination stock
to match the recorded snapshot. It stays in the interactive ERP because the
operator must review the stock and account effects before confirming.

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

Previously reversed orders open with **Optional** selected. Enter the new
charges and confirm **Reopen as Optional** to save the same voucher without
moving stock. Turning Optional off and confirming posts the transfer again.
The previous reversal remains in history. This recovery is available only
through the interactive ERP after verification of the linked journal.

The workflow refuses stale revisions, closed periods, shortages, and corrections
when destination stock has changed since the last reviewed posting. In
particular, it does not recalculate historical sales after the fact. Uncharged transfers remain unchanged until an explicit charge submission. The ordinary
voucher edit/delete/reversal paths cannot change one half of a charged order.

The new request field is interactive ERP-only. It is not granted to the HMD
Connector, offline replay, POS or WhatsApp approvals. The existing connector
audit pin is unchanged: a future binding would need an independent finance
permission, approved request identity, and cross-company and rollback tests.

## Migration release order

Main at `2b9fa1d8` ends with the already-shipped
`0093_factory_label_banner_company_scope`. Keep that migration and its checksum
unchanged. PR #4096 registers its unchanged, still-unshipped SQL as
`0094_stock_transfer_charge_posting` and `0095_stock_transfer_charge_lifecycle`.

If Stock Transfer Orders merges first, Factory Attendance PR #3880 must sync
with main and move its still-pending device and shift-days migrations to
`0096` and `0097`, in that order. Do not change the Attendance branch as part
of this PR. If Attendance merges first after resolving its collision with
banner migration `0093`, move the two still-pending Stock Transfer migrations
to the next free numbers after main before merging this PR. Never renumber
applied migrations or change their checksums.

PostgreSQL 18.7 verification: a fresh 95-migration install and an upgrade
from all 93 migrations on exact main produced the same 12,229-object catalog.
Running the upgrade again applied nothing. With Attendance at `11978ca8`,
both possible release orders were rehearsed using only temporary renumbering
of the unapplied pairs. Both ended with 97 applied migrations and identical
12,361-object catalogs. The actual Attendance branch and production were not
changed. The old 92-migration-base rehearsal is historical evidence only.

## Accounting acceptance cases

The PostgreSQL regression suite posts a $7.00 charge, pays $2.50, reverses the
transfer, and replays that reversal. It verifies the $2.50 creditor debit,
unchanged original payment and cash credit, balanced charge reversal, exact
stock restoration, and no new ledger or stock evidence on replay. It also
finalizes a December draft in January against an open period at the live
inventory cost, verifies the December journal and dated inventory value, and
confirms the same request is rejected atomically if December is closed.
