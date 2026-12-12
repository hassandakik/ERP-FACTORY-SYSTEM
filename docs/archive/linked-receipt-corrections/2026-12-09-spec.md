# Linked ERP receipt corrections: design

Suspend a linked offload by removing only its receipt stock and compensating linked postings in one transaction. Return the container to Tracking with a suspended status and allow audited restoration. Correct Offload Date must move the effective receipt to the selected date in Offloads and Daybook and align canonical inventory and associated accounting posting dates. The originals remain auditable. Do not perform a live action against the screenshot container for verification.

Use a dedicated linked workflow. The old standalone Suspend edits a different offload record and its optional vouchers. A display date override would give misleading Daybook dates. Amending the immutable receipt or adding a second original receipt would break its audit identity and uniqueness. Instead record an append-only chain of compensations and effective versions behind the existing receipt identity.

Require destination and pair permissions, a reason, expected version and idempotency key. Lock the receipt, container and affected inventory, verify original stock and account evidence, preserve original landed value and real payments, keep GIT and historical periodic posting rules distinct, and show a specific refusal for missing evidence, stock already used, or closed periods. Nothing should be written on refusal. No modifying production records as part of release testing.

## Status-only Suspend (hold)

Suspend no longer reverses stock or journals. It appends a `mode:"hold"` lifecycle event that returns the container to Tracking and hides the offload row, while inventory, canonical movements and vouchers stay exactly as posted. Restore appends a matching hold event that returns the receipt to the effective date it had when suspended. Holds can be repeated and work for receipts whose stock ledger has later activity or a shortage, because nothing is reposted. Earlier stock-compensated suspensions (version 2 without a mode) still restore through the verified accounting path. Edit Offload Date is still limited to unmodified (version 1) receipts.

Suspend also marks the receipt's own local charge voucher optional, and Restore posts it again. The flip goes through migration 0060, which allows only the `optional` flag of a linked receipt's local charge voucher to change, only when the hold workflow names that voucher in a transaction-local setting, and only in an open accounting period. The voucher ids are recorded in the lifecycle event.

## Local charges as payments

Linked offload local charges post like the ordinary offload: one Payment voucher per charge, worded "Duties paid for <container>", "Transport charges paid for <container>" or "<description> paid for <container>". Each Payment is recorded in `intercompany_receipt_local_charge_vouchers` (position 0 is the receipt's `local_charge_voucher_id`) before the receipt is inserted, and the receipt guard checks every Payment. Migration 0061 converts existing single local charge Journals in place. Amounts, accounts, dates and optional flags stay the same; the original voucher becomes the first Payment and takes a PV number. Receipts whose journal was compensated, reversed, changed or is in a closed period are left unchanged. Suspend/Restore flips every local charge Payment, and date correction verifies them one by one.
