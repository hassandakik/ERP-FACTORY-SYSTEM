import { describe, expect, it } from "vitest";
import { editLinkedTrade } from "../server/services/intercompany/tradeSync";
import { withRolledBackPool } from "./helpers/routedPoolClient";
import { createIntercompanyTradeWorld } from "./helpers/intercompanyTradeFixture";

describe("paired product edits on the migrated ERP schema", () => {
  it.each([
    ["Properties", "100.00", 0],
    ["destination ERP", "120.00", 4],
  ])(
    "replaces from %s with a %s cost and %s new journals",
    (side, rate, journalCount) =>
      withRolledBackPool(async (client) => {
        const w = await createIntercompanyTradeWorld(client, { separateSourceStock: true });
        const t = await w.trade();
        await t.audit();
        const insertItem = (companyId: number) =>
          w.one(
            `INSERT INTO stock_items (company_id,code,name,uom) VALUES ($1,$2,'Corrected product','kg') RETURNING id`,
            [companyId, `${w.tag}-REPL`]
          );
        const source = await insertItem(w.sourceCompanyId);
        const dest = await insertItem(w.destinationCompanyId);
        const actor = w.identity(side === "Properties" ? w.sourceCompanyId : w.destinationCompanyId);
        const input = {
          tradeId: t.tradeId,
          expectedVersion: 1,
          requestKey: `replacement-${w.tag}`,
          postingDate: "2026-06-10",
          reason: "Supplier corrected the article on the invoice",
          lines: [
            {
              lineLinkId: t.lineLinkId,
              quantity: "1",
              rate,
              itemName: "Bales",
              replacementStockItemId: side === "Properties" ? source : dest,
            },
          ],
        };
        const result = await editLinkedTrade(input, actor);
        // Check the deferred constraint now: the fixture's outer transaction is rolled back.
        await client.query("SET CONSTRAINTS linked_import_product_pair_commit IMMEDIATE");
        expect(result).toMatchObject({ version: 2, landedCost: rate, replayed: false });
        const lines = await w.q<{ id: number; stock_item_id: number; item_name: string; rate: string }>(
          "SELECT id, stock_item_id, item_name, rate::text FROM po_line_items WHERE id IN ($1,$2) ORDER BY id",
          [t.sourceLineId, t.destinationLineId]
        );
        expect(lines).toEqual([
          { id: t.sourceLineId, stock_item_id: source, item_name: "Corrected product", rate },
          { id: t.destinationLineId, stock_item_id: dest, item_name: "Corrected product", rate },
        ]);
        const [revision] = await w.q<{ posted_voucher_ids: number[] }>(
          "SELECT posted_voucher_ids FROM intercompany_trade_revisions WHERE id=$1",
          [result.revisionId]
        );
        expect(revision.posted_voucher_ids).toHaveLength(journalCount);
        if (journalCount) {
          const legs = await w.q<{ company_id: number; debit: string; credit: string }>(
            `SELECT v.company_id, SUM(e.debit_amount)::text AS debit, SUM(e.credit_amount)::text AS credit
           FROM vouchers v JOIN voucher_entries e ON e.voucher_id=v.id
           WHERE v.id=ANY($1::int[]) GROUP BY v.company_id ORDER BY v.company_id`,
            [revision.posted_voucher_ids]
          );
          expect(legs).toEqual([
            { company_id: w.sourceCompanyId, debit: "60.00", credit: "60.00" },
            { company_id: w.destinationCompanyId, debit: "20.00", credit: "20.00" },
          ]);
        }
        const originals = await w.q<{ total_amount: string }>(
          "SELECT total_amount::text FROM vouchers WHERE id=ANY($1::int[])",
          [Object.values(t.vouchers)]
        );
        expect(originals.map((v) => v.total_amount)).toEqual(["100.00", "100.00", "100.00", "100.00"]);
        expect(await editLinkedTrade(input, actor)).toMatchObject({ revisionId: result.revisionId, replayed: true });
      }),
    30_000
  );
});
