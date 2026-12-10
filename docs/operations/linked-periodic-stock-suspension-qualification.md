# Linked historical-periodic offload suspension

Ordinary ERP Suspend returns a container to Tracking, removes its bales and the exact inventory value originally posted, and marks its own offload charges optional. A later Restore posts those charges again. It does not delete the original records or prohibit a genuine negative quantity.

Linked historical-periodic receipts now use the same inventory policy, with these additional controls:

- Use the immutable receipt and canonical movement plus the verified original net inventory delta. Under shortage settlement the gross landed cost and measured inventory delta can differ. Do not undo later sales or transfers.
- Keep any incremental shortage at the correct provisional cost and append a dated canonical movement, dated inventory evidence and versioned lifecycle evidence within the same authorized transaction as the charge flags. A failed update rolls back the entire change.
- On older status-only holds, **Complete stock suspension** applies the missing inventory leg once. Restore of an old hold that has never applied a stock leg does not add inventory. Restore of a completed stock suspension must still match the protected suspended image at the receiving shop.
- Report the original-cost goods in Stock On The Way while the stock leg is suspended, and return it to the received basis on restore. Do not create a periodic inventory journal. A company that now uses perpetual inventory requires a separate reviewed correction.
- Unchanged: linked GIT holds, legacy ordinary offloads, permissions, accounting period locks, existing invoice payments and original voucher numbers.

No data repair runs when this code deploys. Existing holds are updated only when an authorized user explicitly applies **Complete stock suspension**.
