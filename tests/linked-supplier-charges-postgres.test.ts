import { expect, it } from "vitest";
import { editLinkedTrade } from "../server/services/intercompany/tradeSync";
import { createIntercompanyTradeWorld } from "./helpers/intercompanyTradeFixture";
import { withRolledBackPool } from "./helpers/routedPoolClient";

it("mirrors supplier charge corrections, replays once and reverses only the difference", () =>
  withRolledBackPool(async (client) => {
    const w = await createIntercompanyTradeWorld(client);
    const t = await w.trade();
    await t.audit({ technicalProfitNetting: true });
    const edit = (expectedVersion: number, freight: string, discount: string) =>
      editLinkedTrade(
        {
          tradeId: t.tradeId,
          expectedVersion,
          requestKey: "charges-" + w.tag + "-" + expectedVersion,
          postingDate: "2026-12-10",
          reason: "Correct supplier invoice charges",
          lines: [{ lineLinkId: t.lineLinkId, itemName: "Bales", quantity: "1", rate: "100" }],
          supplierCharges: {
            freight,
            discount,
            documentCharges: "200",
            surcharge: "0",
            fumigation: "0",
            otherCharges: "0",
          },
        },
        w.identity()
      );
    const first = await edit(1, "3730", "0");
    expect(first.landedCost).toBe("4030.00");
    expect((await edit(1, "3730", "0")).replayed).toBe(true);
    const reduced = await edit(first.version, "3700", "10");
    expect(reduced.landedCost).toBe("3990.00");
    const offset = await edit(reduced.version, "3710", "20");
    expect(offset.landedCost).toBe("3990.00");
    const rows = await w.q("SELECT freight, discount, document_charges FROM purchase_orders WHERE container_id=$1", [
      t.containerId,
    ]);
    expect(rows).toEqual(Array(2).fill({ freight: "3710.00", discount: "20.00", document_charges: "200.00" }));
    expect(await w.q("SELECT charges_total,grand_total FROM containers WHERE id=$1", [t.containerId])).toEqual([
      { charges_total: "3890.00", grand_total: "3990.00" },
    ]);
    const balances = await w.q(
      `SELECT supplier_id, SUM(COALESCE(credit_amount,0)-COALESCE(debit_amount,0))::numeric(20,2) AS amount
 FROM voucher_entries WHERE voucher_id IN (SELECT unnest(posted_voucher_ids) FROM intercompany_trade_revisions WHERE trade_id=$1)
 AND supplier_id IS NOT NULL GROUP BY supplier_id`,
      [t.tradeId]
    );
    expect(balances).toEqual(
      expect.arrayContaining(
        [w.externalSupplierId, w.partnerSupplierId].map((supplier_id) => ({ supplier_id, amount: "3890.00" }))
      )
    );
  }));
