/**
 * The daily rental job posts each company's due rent for every module through
 * the same path as the Admin/Owner action, and no longer runs the retired
 * legacy prepaid recognition (now an Owner preview/apply tool): that module is
 * never even loaded. Database reads and posting are stubbed.
 */
import { describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  legacyLoaded: false,
  post: vi.fn(async (companyId: number, module: string, _options?: { trigger: string }) => ({
    accrued: companyId === 2 && module === "PROPERTIES" ? 3 : 0,
    scheduledPaymentsPosted: 1,
    scheduledPaymentsFailed: 0,
    skipped: [] as unknown[],
  })),
}));
vi.mock("../server/db", () => ({ pool: { query: vi.fn(async () => ({ rows: [{ id: 2 }, { id: 5 }] })) } }));
vi.mock("../server/services/rental/dueRentalPosting", () => ({ postDueRentalForCompany: h.post }));
vi.mock("../server/services/rental/legacyPrepaidRecognitionRepair", () => {
  h.legacyLoaded = true;
  return {};
});

import { runDailyRentalAccrual } from "../server/services/scheduler/scheduled-jobs";

describe("daily rental accrual job", () => {
  it("posts every company and module through the shared due-rent path and never the legacy repair", async () => {
    const totals = await runDailyRentalAccrual();
    expect(h.post.mock.calls.map(([companyId, module, options]) => [companyId, module, options])).toEqual([
      [2, "ERP", { trigger: "scheduler" }],
      [2, "FACTORY", { trigger: "scheduler" }],
      [2, "PROPERTIES", { trigger: "scheduler" }],
      [5, "ERP", { trigger: "scheduler" }],
      [5, "FACTORY", { trigger: "scheduler" }],
      [5, "PROPERTIES", { trigger: "scheduler" }],
    ]);
    expect(totals).toEqual({ accrued: 3, scheduledPaymentsPosted: 6, skipped: 0, failed: 0 });
    expect(h.legacyLoaded).toBe(false);
  });
});
