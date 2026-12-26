# Historical release-note recovery

The December 26 recovery entry consolidates previously merged changes, not new implementations. This map prevents re-announcing the same PRs in later audits. The historical scan covered merges from #3928 through #4289 (324 PRs). 275 contributed release history directly; six were recovered by #4295 and #4188 is already described in v3.38.5 (#4203). The remaining 42 PRs are grouped below; overlapping fixes are summarized once. Later enhancements already announced elsewhere are not repeated.

| PRs | Recovered change |
| --- | --- |
| #3913 | Maintenance: repaired legacy analytics request handling, retail location dialogs, and related regression and architecture checks. |
| #3938, #3941 | Online Retail: commercial invoices create separate named and barcoded physical sacks for each quantity; goods and charges are allocated to the cent, with atomic batch saving and duplicate-invoice protection. |
| #3947 | Global Ledger: authorized ERP, Properties and Supplier Partner users can open accounts and statements across eligible companies without changing the active company. |
| #3991 | Kinshasa Net Position: shows recorded stock and account openings separately from unexplained differences, with dated reconciliation evidence. |
| #4013 | Retail sack imports and saved sacks show recorded Factory production costs for finalized invoices, keeping booked values and identifying catalog fallback prices. |
| #4014 | Factory Production overview hides the experimental and running rate displays while preserving selling, cost and cumulative rates. |
| #3884 | Browser offline workspace: consolidated the opt-in saved-page preparation, snapshot protection, queued-operation review and receipt/identity safeguards. Unsupported legacy work remains subject to supervised review. |
| #4030 | Online Retail WhatsApp order notifications show category, color, size and quantity, attach the catalog photo and link directly to the order in the ERP inbox. |
| #4031, #4033 | Online Retail catalog: limits cart quantities to reservation-adjusted stock, rechecks availability at checkout, refreshes quietly, and follows the device's light or dark appearance. |
| #4043 | RAMADAN EUR exchange wallet statements display two decimal places without changing stored precision. |
| #4044 | Factory order verification includes a Trips shortcut with the trip count and links to existing dispatch details. |
| #4046 | POS: saving or clearing the Left Port date on a linked OTW container now respects the active tracking company and shop. |
| #4051 | Maintenance: added targeted accounting idempotency, inventory movement evidence and tenant authorization regression checks. |
| #4054, #4059 | Settings: the Pressing Operator access preset is available under Advanced Restrictions, exposing Pressing Scan and Production Targets while protecting other Stock Entry tabs and their APIs. |
| #4055, #4062, #4063, #4064, #4176 | Linked periodic offload reversals: verified receipts can return to OTW across ERP companies even when later stock use creates a negative shortage. The original quantity, cost and shortage evidence are preserved; later vouchers and payments are not undone. Related migration and schema guards were corrected. |
| #4065, #4066 | Stock Query purchase history excludes containers with active offloads or intercompany receipts, even if their displayed status is stale; a genuine reversal can make the purchase visible again. |
| #4068, #4069 | Factory Payroll, employee details, Payroll Payable and current Net Position use authoritative employee ledger balances instead of stale cached amounts. |
| #4070, #4071 | Inventory cost reconciliation includes signed linked receipt, hold and restore evidence; the verified difference is included once in Stock Adjustment totals and exports without changing booked inventory. |
| #4080 | MHD proforma Excel exports retain unmatched items using the entered or ERP article code and item name. |
| #4151 | Maintenance: updated the CSV parser to address formula escaping and excessive parsing work on specially crafted input. |
| #4177 | Properties rental reconciliation: income, guarantee and named cash account rows open their corresponding ledger statements. |
| #4195 | Optional transfers: persisted draft charges are distinguished from unsaved edits; item-only changes go through revision review, and confirmed removal of the last unposted charge is recorded under lock. |
| #4224 | Automatic A4 and sticker printing: fitted label rendering retains the full barcode and text, exact stock sizes and 300 DPI; browser printing remains available. |
| #4228 | QZ Tray dual-printer printing: reuses trusted connections, overlaps printer validation and PDF creation, submits paper and sticker jobs concurrently and preserves independent acknowledgement and lossless output. |
| #4227 | Christmas header: keeps the sleigh, snowfall, countdown, fireplace and gift within a compact area that follows the light or dark theme. |
| #4233, #4236, #4237 | Maintenance: corrected the freight migration registry, tenant context for the rolled-back transfer repair, and transfer-entry schema guard registration to restore deployment safely. |
| #4235, #4241 | Stock transfers: landed charges post directly on the original transfer, appear in line rates and totals, and verified historical Kolwezi charges were consolidated without repeating inventory valuation. |
| #4254, #4256 | Arabic account statements: corrected PDF Arabic shaping, wrapping, full-height rows, alignment and currency order; repaired the simulator metric identifier. |
