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
new orders with no source or destination shortages. The draft remains on the
device; optional charged posting, editing, and coordinated reversal are not
supported in Phase 3. Existing uncharged transfers are unchanged. The transfer
and its linked journal cannot be edited, unposted, deleted or independently
reversed through the ordinary voucher workflows.

The new request field is interactive ERP-only. It is not granted to the HMD
Connector, offline replay, POS or WhatsApp approvals. The existing connector
audit pin is unchanged: a future binding would need an independent finance
permission, approved request identity, and cross-company and rollback tests.
