# Phase 6 — approved orders to POS sales

In Retail → Inventory → Online orders, select Approved and Fulfill for the
allocated location. Verify the received payment account and current POS total,
then confirm the paid sale. Approval alone never posts money. The online order
inbox retains each location's POS sale reference, actor and date. For orders
allocated across stores, fulfill each location separately. The state remains
approved until every location has a linked sale, then changes to completed.
Cancelling a partially fulfilled order releases only remaining holds, not posted
sales. Ordinary POS returns/cancellations follow the existing accounting rules
and do not recreate the online reservation. The original sale link is retained.

The optional onlineOrderId on the existing sale endpoint is human-only,
company-wide Owner/Admin, not a new connector operation. Exact reserved
variant/location quantities, explicit payment, current POS price/promotions/tax,
normal account/discount checks, sack cost provenance, stock movements, and
accounting settlement apply. The inbox supports received cash/bank payments;
credit or manual price changes are not offered in this checkout interface.
No automatic payment collection or delivery dispatch is introduced.

The order row is locked, then normal POS company/variant locks and inventory
locks are taken. A unique location-to-sale link suppresses only that location's
hold inside the sale transaction; rollback restores hold and stock and removes
any tentative sale or voucher. Other orders' holds remain protected by the
existing trigger. Same-request retry returns the linked sale; another payload
cannot create a second sale for the same location. A foreign order or unapproved
order cannot consume a reservation. The original allocation remains available
for audit. Offline queuing is deliberately disabled for this paid action.

Run the disposable PostgreSQL fulfillment and earlier reservation/notification/
phone/staff suites, route-access checks and normal retail POS regressions.
No production transactions or external WhatsApp messages are made in tests.
