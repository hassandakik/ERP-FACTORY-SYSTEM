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
and save to finalize. An incomplete local draft can still be restored.

For posted orders, edit charges on the Stock Transfer Order screen. A
correction updates destination valuation and posts only the change to Inventory
and creditors, preserving the original voucher and journal. To cancel the
whole movement, use **Reverse charged order**. Reversal returns the original
quantity and value to each source, takes the landed value out of the destination,
and reverses the outstanding *charge entries* without touching any payments.
If a charge was already paid, the reversal leaves the corresponding credit on
the creditor account for separate settlement. It does not refund cash.

The workflow refuses stale revisions, closed periods, shortages, and corrections
when destination stock has changed since the last reviewed posting. In
particular, it does not recalculate historical sales after the fact. Existing
uncharged transfers and historical vouchers remain unchanged. The ordinary
voucher edit/delete/reversal paths cannot change one half of a charged order.

The new request field is interactive ERP-only. It is not granted to the HMD
Connector, offline replay, POS or WhatsApp approvals. The existing connector
audit pin is unchanged: a future binding would need an independent finance
permission, approved request identity, and cross-company and rollback tests.
