# Phase 11 release verification

## Factory to Retail acceptance

The linked receipt test follows the same Factory bale through Retail using a fresh PostgreSQL database with numbered migrations 0001 through 0035. An advance invoice booking establishes a single $200 payable. Receiving the physical sack adopts the booked voucher. Operators enter 150 and 50 pieces, submit the contents and offload 80 and 120 pieces. Retrying either offload preserves the original movements.

| Checkpoint | Net sales | Cost of goods sold | Gross profit | Inventory at cost |
| --- | ---: | ---: | ---: | ---: |
| Sell 120 of 200 pieces at $5 | $600 | $120 | $480 | $80 |
| Return one piece at its original cost | $595 | $119 | $476 | $81 |

The full $200 supplier payment clears the Retail payable and Factory receivable. Replaying the payment preserves the original journals. The test also checks the Retail supplier's general ledger balance independently.

Run the integration test through the repository's backend Vitest configuration with a migrated disposable PostgreSQL database. The scenario is in `tests/retail-sack-source-linkage-db.test.ts`. The fractional exchange-rate UI regression is in `tests/ui/retail-sack-intake-currency.test.tsx`.

## Browser acceptance

The authenticated Chromium test enters a $200 external receipt, adds 150 pieces manually and imports 50 from an Excel workbook. It verifies receiving and shop stock at each step as the operator offloads 80 and 120 pieces. The original payable stays at $200. A background refresh can finish while the confirmation dialog is open. The operator can continue if the receipt and permissions still match the reviewed state.

The browser scenario runs in the transactional browser suite as `tests/e2e/retail-sack-operator.mjs`. It checks that the selected destination receives exactly 80 pieces on the first offload and 120 on the second.

## Operator access

Open **Online Retail → Inventory → Sack Management**. Factory receipts use the amount booked on the linked dispatch. For an external supplier, choose the invoice currency and enter the historical number of invoice currency units per US dollar. A ZMW 4,650.50 sack at 23.2525 ZMW per USD has a $200 base cost.

The server reads five activation settings. Enable each corresponding operation with the value `true` when releasing the verified workflow. Existing role, company and location permissions continue to apply.

| Setting | Operation |
| --- | --- |
| `RETAIL_SACK_CONFIRMATION_ENABLED` | Post or adopt the supplier payable and receive the pending sack |
| `RETAIL_SACK_SUBMISSION_ENABLED` | Submit the contents to receiving inventory |
| `RETAIL_SACK_OFFLOAD_ENABLED` | Move pieces from the receiving location |
| `RETAIL_SACK_REVERSAL_ENABLED` | Reverse eligible receipts or linked dispatches |
| `RETAIL_SACK_PAIRED_PAYMENT_ENABLED` | Post or reverse linked Retail and Factory payments |
