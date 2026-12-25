/** Receiving a linked trade and correcting the receipt: a disagreeing store or a foreign stock row stops the whole posting. */
import { afterEach, describe, expect, it, vi } from "vitest";

import { exactDestinationReceiptPlan } from "../server/services/intercompany/planLinkedTradeReceipt";
import { awaitingReceipt, receivedFromExcel, refusal, stockOf } from "./helpers/money99aReceipt";
import { withRolledBackPool } from "./helpers/routedPoolClient";

afterEach(() => vi.unstubAllEnvs());

describe("planning a receipt", () => {
  const lines = [{ stockItemId: 1, quantity: "2", lineTotal: "100.00" }];

  it("spreads the landed cost over the goods, after the purchase discount", () => {
    expect(exactDestinationReceiptPlan(lines, "100.00", "120.00")).toMatchObject([{ stockItemId: 1, value: "120.00" }]);
    expect(exactDestinationReceiptPlan(lines, "100.00", "90.00", "10.00")).toMatchObject([{ value: "90.00" }]);
    for (const [landed, discount] of [
      ["90.00", "0"],
      ["100.00", "-1.00"],
      ["100.00", "101.00"],
    ])
      expect(() => exactDestinationReceiptPlan(lines, "100.00", landed, discount)).toThrow("do not reconcile");
  });

  it("is refused when the item or the stock row belongs to another company", async () => {
    await withRolledBackPool(async (client) => {
      const { w, companyId, locationId, receive } = await awaitingReceipt(client);
      const items = "SELECT id FROM stock_items WHERE company_id = $1";
      const foreignItem = await refusal(
        w,
        [`UPDATE stock_items SET company_id = $2 WHERE company_id = $1`, [companyId, w.sourceCompanyId]],
        () => receive()
      );
      expect(foreignItem).not.toBe("accepted");
      const foreignRow = await refusal(
        w,
        [
          `INSERT INTO inventory (company_id, location_id, stock_item_id, quantity, average_rate, total_value)
           SELECT $2, $3, id, 5, 1, 5 FROM stock_items WHERE id IN (${items})`,
          [companyId, w.sourceCompanyId, locationId],
        ],
        () => receive()
      );
      expect(foreignRow).toBe("Destination inventory belongs to another company");
      expect(await stockOf(w, companyId)).toEqual([]);
      await receive();
      expect(await stockOf(w, companyId)).toEqual([{ quantity: 1, value: 100 }]);
    });
  });
});

describe("a receipt posted again", () => {
  it("is undone when the store reports another stock value than the original", async () => {
    await withRolledBackPool(async (client) => {
      let wrong = true;
      const { w, companyId, suspend, restore } = await receivedFromExcel(client, (ports) => ({
        ...ports,
        receive: async (input) => {
          const result = await ports.receive(input);
          const image = result.exactReceiptImage;
          if (!wrong || !image) return result;
          return { ...result, exactReceiptImage: { ...image, after: { ...image.after, totalValue: "99.00" } } };
        },
      }));
      const full = await stockOf(w, companyId);
      expect(
        await refusal(w, null, () =>
          suspend({ action: "correct-date", correctionDate: "2026-06-20", replacementDate: "2026-06-21" })
        )
      ).toBe("Reposted inventory differs from the original receipt");
      expect(await stockOf(w, companyId)).toEqual(full);
      await suspend();
      expect(await refusal(w, null, () => restore())).toBe(
        "Restored stock does not match the verified suspended receipt"
      );
      expect(await stockOf(w, companyId)).toEqual([]);
      wrong = false;
      await restore();
      expect(await stockOf(w, companyId)).toEqual(full);
    });
  });
});
