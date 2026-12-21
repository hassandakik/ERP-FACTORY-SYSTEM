# Fresh Start purchase order corrections

Use Edit PO on an open Golden Coast Fresh Start Excel container. Prices are before discount. Saving applies the stored discount and invoice charges and adjusts the existing Goods OTW voucher. Closed periods and other funding origins are refused.

## Connector scope

The ERP form uses the existing Phase 8 Excel import endpoint with an explicit revise-po action, the original order snapshot and the complete replacement line list. The SP container management permission still applies. This correction changes an existing posted voucher and requires the operator to review the old and new invoice amounts. It is excluded from HMD tools pending separate authorization and review. No connector operation or permission is enabled.
