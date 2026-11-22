/**
 * Full offline mode (Phase D5): the accounting writes that stay online-only. On
 * a PC (read-only or entry mode) each answers 423 OFFLINE_PC_LOCAL_READ_ONLY,
 * as every write not listed in localReadOnlyGuard.ts does; this list records
 * the decision and why, and tests/pc-sync-offline-online-only.test.ts keeps it
 * true. Taking one offline means removing it here first.
 */
export const PC_LOCAL_ONLINE_ONLY_ROUTES: ReadonlyArray<{ route: string; example: string; why: string }> =
  Object.freeze([
    {
      route: "PATCH /api/vouchers/:id",
      example: "PATCH /api/vouchers/41",
      why: "Free-form edit of any voucher type; each type a PC enters has its own offline edit.",
    },
    {
      route: "PUT /api/vouchers/:id/with-entries",
      example: "PUT /api/vouchers/41/with-entries",
      why: "Replaces a voucher's entries wholesale across types; no exact replay against a changed cloud voucher.",
    },
    {
      route: "PATCH /api/vouchers/:id/optional",
      example: "PATCH /api/vouchers/41/optional",
      why: "Optional (draft) vouchers post nothing; they are finished online.",
    },
    {
      route: "PATCH /api/vouchers/:id/transfer",
      example: "PATCH /api/vouchers/41/transfer",
      why: "Legacy Stock Transfer voucher edit; the stock transfer workflow (PUT /api/stock-transfers/:id) is offline.",
    },
    {
      route: "PATCH /api/vouchers/:id/adjustment",
      example: "PATCH /api/vouchers/41/adjustment",
      why: "Consumption/Production/Mixed vouchers are not created on a PC; they move with the factory screens (Phase E).",
    },
    {
      route: "POST /api/vouchers/bulk-delete",
      example: "POST /api/vouchers/bulk-delete",
      why: "Admin bulk operation over many vouchers; run against the cloud's full picture.",
    },
    {
      route: "POST /api/ledger-accounts/bulk-delete",
      example: "POST /api/ledger-accounts/bulk-delete",
      why: "Admin bulk retirement of accounts; run against the cloud's full picture.",
    },
    {
      route: "DELETE /api/ledger-accounts/:id",
      example: "DELETE /api/ledger-accounts/41",
      why: "Retiring an account depends on every posted line naming it, which only the cloud has.",
    },
    {
      route: "POST /api/ledger-accounts/zero-balances",
      example: "POST /api/ledger-accounts/zero-balances",
      why: "Owner year-end operation over all balances; run against the cloud's full picture.",
    },
  ]);
