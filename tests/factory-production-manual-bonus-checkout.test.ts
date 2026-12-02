/**
 * Manual Production Bonuses schema: one payout per worker per request key and
 * one payment claim per voucher. The payout, replay, duplicate-week refusal,
 * reversal and Daybook behaviour are exercised over HTTP in
 * tests/factory-manual-production-bonus-coverage.test.ts,
 * tests/factory-production-bonus-checkout-routes-coverage.test.ts,
 * tests/factory-bonus-claim-lock.test.ts,
 * tests/factory-bonus-daybook-reversal-http.test.ts and, for the checkout
 * screen, tests/ui/production-bonus-checkout-behavior.test.tsx.
 */
import { describe, expect, it } from "vitest";

import { manifestEntry, tableConstraints } from "./helpers/schemaManifest";

describe("Manual Production Bonuses schema", () => {
  it("keeps one payout per worker per request and one claim per voucher", () => {
    const constraints = tableConstraints("factory_target_bonus_manual_payments");
    expect(constraints).toContain("UNIQUE (company_id, request_key, worker_id)");
    expect(constraints).toContain("UNIQUE (payment_voucher_id)");
    expect(
      manifestEntry(
        "constraint",
        "public.factory_target_bonus_manual_payments.factory_manual_bonus_request_worker_unique"
      )
    ).toBeDefined();
    expect(
      manifestEntry("constraint", "public.factory_target_bonus_manual_payments.factory_manual_bonus_voucher_unique")
    ).toBeDefined();
  });
});
