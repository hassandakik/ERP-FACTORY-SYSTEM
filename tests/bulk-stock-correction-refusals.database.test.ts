/**
 * Bulk stock correction matches a sheet to the original production vouchers.
 * Anything it cannot correct safely must come back with a reason and no match.
 */
import { describe, expect, it } from "vitest";

import { rowInserter } from "./helpers/insertRow";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { expectReplies, ok } from "./helpers/routeReplies";

const PREVIEW = "/api/stock-adjustments/bulk-correction/preview";
const APPLY = "/api/stock-adjustments/bulk-correction/apply";
const DAY = "2026-05-04";

async function production(w: FactoryWorld) {
  const insert = rowInserter(w.one);
  const company_id = w.companyId;
  const coats = await insert("stock_items", { company_id, code: "CO", name: "Winter  Coats", uom: "bale" });
  const rags = await insert("stock_items", { company_id, code: "RA", name: "Rags", uom: "bale" });
  const make = async (lines: [item: number, quantity: string, rate: string, total: string][], day = DAY) => {
    const voucher = await insert("vouchers", {
      company_id,
      location_id: w.locationId,
      voucher_number: `PR-${lines.length}-${lines[0][1]}`,
      voucher_type: "Production",
      voucher_date: day,
      total_amount: "0",
    });
    const adjustment = await insert("stock_adjustment_vouchers", {
      voucher_id: voucher,
      location_id: w.locationId,
      adjustment_type: "Production",
    });
    const items = [];
    for (const [stock_item_id, quantity, rate, total_amount] of lines)
      items.push(
        await insert("stock_adjustment_items", {
          adjustment_id: adjustment,
          stock_item_id,
          quantity,
          rate,
          total_amount,
        })
      );
    return { voucher, adjustment, items };
  };
  const row = (name: string, produced: number) => ({ date: DAY, location: " yard ", name, produced });
  const preview = async (name: string, produced: number) =>
    (await ok(w, "post", PREVIEW, { companyId: company_id, rows: [row(name, produced)] })).rows[0];
  return { coats, rags, make, preview, row };
}

describe("bulk stock correction preview", () => {
  it("matches one original line by date, location, item and quantity", async () => {
    await withFactoryWorld(
      async (w) => {
        const p = await production(w);
        const made = await p.make([
          [p.coats, "10", "2", "20"],
          [p.rags, "4", "1", "4"],
        ]);
        expect(await p.preview("winter coats", 10)).toEqual({
          message: "",
          match: {
            voucherId: made.voucher,
            voucherNumber: "PR-2-10",
            lineId: made.items[0],
            itemCode: "CO",
            produced: 10,
            token: expect.stringMatching(/^[a-f0-9]{64}$/),
          },
        });
        expect(await p.preview("winter coats", 9)).toEqual({
          match: null,
          message: "No exact date/location/item/produced quantity match.",
        });
        await p.make([[p.coats, "10", "2", "20"]]);
        expect(await p.preview("Winter Coats", 10)).toEqual({
          match: null,
          message: "Multiple matching original lines; review manually.",
        });
      },
      { companyType: "erp" }
    );
  });

  it("gives the reason when the voucher must not be corrected this way", async () => {
    await withFactoryWorld(
      async (w) => {
        const p = await production(w);
        const made = await p.make([
          [p.coats, "10", "2", "20"],
          [p.rags, "4", "1", "4"],
        ]);
        const other = await p.make([[p.rags, "1", "1", "1"]], "2026-05-05");
        const blocked = async (change: string, params: unknown[], message: string) => {
          await w.q("SAVEPOINT before_change");
          await w.q(change, params);
          expect(await p.preview("Winter Coats", 10), change).toEqual({ match: null, message });
          await w.q("ROLLBACK TO SAVEPOINT before_change");
        };
        const voucher = [made.voucher];
        await blocked(
          "UPDATE vouchers SET voucher_type = 'Journal' WHERE id = $1",
          voucher,
          "Not a supported production voucher."
        );
        await blocked(
          "UPDATE vouchers SET optional = true WHERE id = $1",
          voucher,
          "Optional/draft voucher: correct it separately."
        );
        await blocked(
          "UPDATE vouchers SET source_module = 'ERP_MANAGEMENT_REVERSAL' WHERE id = $1",
          voucher,
          "Protected voucher: use its originating workflow."
        );
        await blocked(
          "UPDATE vouchers SET reversal_of_voucher_id = $2 WHERE id = $1",
          [made.voucher, other.voucher],
          "Engine-owned or reversal voucher: manual review required."
        );
        await blocked(
          "INSERT INTO waste_dispatches (company_id, dispatch_date, dispatch_number, location_id, voucher_id) VALUES ($1, '2026-05-04', 'W-1', $2, $3)",
          [w.companyId, w.locationId, made.voucher],
          "Linked, inconsistent or out-of-scope voucher: manual review required."
        );
        await blocked(
          "UPDATE stock_adjustment_items SET rate = -1 WHERE id = $1",
          [made.items[1]],
          "Invalid historical quantity or rate; manual review required."
        );
        await blocked(
          "UPDATE stock_adjustment_items SET stock_item_id = $2 WHERE id = $1",
          [made.items[1], p.coats],
          "Duplicate item/direction in original voucher: manual review required."
        );
        expect((await p.preview("Winter Coats", 10)).match).toMatchObject({ voucherId: made.voucher });
      },
      { companyType: "erp" }
    );
  });
});

describe("applying a bulk stock correction", () => {
  it("refuses a changed voucher, too large a removal and a rounded original value, and changes nothing", async () => {
    await withFactoryWorld(
      async (w) => {
        const p = await production(w);
        const made = await p.make([[p.coats, "3", "3.33", "10"]]);
        const { match } = await p.preview("Winter Coats", 3);
        const line = { voucherId: match.voucherId, lineId: match.lineId, token: match.token, remove: 1 };
        const apply = (...selections: object[]) => ({
          companyId: w.companyId,
          reason: "Miscount",
          confirm: true,
          selections,
        });
        await expectReplies(w, [
          ["post", APPLY, apply(line, line), 409, "The same original line was selected twice. Combine the quantities."],
          [
            "post",
            APPLY,
            apply({ ...line, token: "0".repeat(64) }),
            409,
            "Original voucher changed. Run preview again",
          ],
          ["post", APPLY, apply({ ...line, remove: 4 }), 409, "Removal quantity exceeds the original production"],
          ["post", APPLY, apply({ ...line, lineId: made.items[0] + 1 }), 409, "the line is no longer valid"],
          [
            "post",
            APPLY,
            apply(line),
            409,
            "Historical rate/value differs; this partial correction requires manual review.",
          ],
          ["post", APPLY, { ...apply(line), companyId: w.companyId + 1 }, 403, "Forbidden"],
        ]);
        expect(
          await w.q("SELECT quantity, total_amount FROM stock_adjustment_items WHERE id = $1", [made.items[0]])
        ).toEqual([{ quantity: "3.000", total_amount: "10.00" }]);
      },
      { companyType: "erp" }
    );
  });

  it("is only for ERP companies", async () => {
    await withFactoryWorld(async (w) => {
      const p = await production(w);
      await expectReplies(w, [
        [
          "post",
          PREVIEW,
          { companyId: w.companyId, rows: [p.row("Coats", 1)] },
          409,
          "Select an ERP company before using bulk correction.",
        ],
      ]);
    });
  });
});
