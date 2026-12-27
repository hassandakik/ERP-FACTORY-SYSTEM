/** The opening-stock audit log: past stock is worked back from today's, and the audit changes no figure. */
import { describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.DEBUG_HISTORICAL_INVENTORY = "1";
});

import { db } from "../server/db";
import { logger } from "../server/lib/logger";
import { calculateHistoricalLocationInventory } from "../server/services/helpers/calculateHistoricalLocationInventory";
import { rowInserter } from "./helpers/insertRow";
import { voucherOf } from "./helpers/money99aVoucher";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";

describe("stock on a past day", () => {
  it("is today's stock without later adjustments, and the audit shows how it was reached", async () => {
    await withFactoryWorld(
      async (w) => {
        const insert = rowInserter(w.one);
        const item = await insert("stock_items", {
          company_id: w.companyId,
          code: `${w.tag}I`,
          name: "Bale",
          uom: "PCS",
        });
        await insert("inventory", {
          company_id: w.companyId,
          location_id: w.locationId,
          stock_item_id: item,
          quantity: "70",
          average_rate: "10",
          total_value: "700",
        });
        const voucher = await voucherOf(w, [], { voucher_type: "Consumption", voucher_date: "2026-07-07" });
        const adjustment = await insert("stock_adjustment_vouchers", {
          voucher_id: voucher,
          location_id: w.locationId,
          adjustment_type: "Consumption",
        });
        await insert("stock_adjustment_items", {
          adjustment_id: adjustment,
          stock_item_id: item,
          quantity: "-30",
          rate: "10",
          total_amount: "300",
        });
        const log = vi.spyOn(logger, "info");
        const rows = await calculateHistoricalLocationInventory(w.locationId, w.companyId, "2026-06-30", db);
        const audit = log.mock.calls
          .map(([message]) => String(message))
          .filter((text) => text.includes("DEBUG sample"));
        log.mockRestore();
        const found = rows.filter((row) => row.stockItemId === item);
        expect(found.map((row) => [row.quantity, row.totalValue].map(Number))).toEqual([[100, 1000]]);
        expect(audit).toHaveLength(1);
        expect(audit[0]).toMatch(/currentQty=70 .*reversed\)=-30 historicalOpeningQty=100/);
      },
      { companyType: "erp" }
    );
  });
});
