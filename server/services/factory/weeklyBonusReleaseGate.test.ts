/**
 * Weekly bonus schema: the one-time payment claim references its immutable
 * review and allows one claim per company, week and worker. Route access is
 * exercised in tests/factory-weekly-bonus-route-access.test.ts, the shared
 * claim lock in tests/factory-bonus-claim-lock.test.ts, approval, posting and
 * reversal in tests/factory-weekly-bonus-review-coverage.test.ts and
 * tests/factory-weekly-bonus-payment-coverage.test.ts, and the Excel export in
 * tests/ui/weekly-bonus-payments-excel.test.ts.
 */
import { describe, expect, it } from "vitest";

import { hasTable, tableConstraints } from "../../../tests/helpers/schemaManifest";

describe("weekly bonus schema", () => {
  it("defines the weekly review table that one-time payment claims reference", () => {
    expect(hasTable("factory_target_bonus_weekly_reviews")).toBe(true);
    expect(hasTable("factory_target_bonus_weekly_payments")).toBe(true);
    const payment = tableConstraints("factory_target_bonus_weekly_payments");
    expect(payment).toContain(
      "FOREIGN KEY (review_id) REFERENCES factory_target_bonus_weekly_reviews(id) ON DELETE RESTRICT"
    );
    expect(payment).toContain("UNIQUE (company_id, week_start, worker_id)");
  });
});
