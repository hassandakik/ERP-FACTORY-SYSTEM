import { describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { db } from "../server/db";
import { withRolledBackPool } from "./helpers/routedPoolClient";
import {
  lockInventoryRowExact,
  setSackInventoryQuantity,
} from "../server/services/retail/retailStockLedger";
import { readSackAwareRetailValue } from "../server/services/retail/readSackAwareRetailValue";
import { projectSackReceipt } from "../server/services/retail/retailSackReceiptProjection.mjs";
import { retailLocationAssetControl } from "../server/services/retail/retailLocationAssetControl";

describe("exact mixed-stock inventory basis", () => {
  it("keeps repeated sub-cent additions on a large ordinary opening and reconciles two locations to one ledger without duplicating it", async () =>
    withRolledBackPool(async (client) => {
      const insert = async (
        query: string,
        params: unknown[] = [],
      ): Promise<number> => (await client.query(query, params)).rows[0].id;
      const company = await insert(
        "INSERT INTO companies(code,name,company_type,base_currency) VALUES('SACKBASIS','Stock basis','retail','USD') RETURNING id",
      );
      const location = await insert(
        "INSERT INTO locations(company_id,code,name) VALUES($1,'A','First') RETURNING id",
        [company],
      );
      const other = await insert(
        "INSERT INTO locations(company_id,code,name) VALUES($1,'B','Second') RETURNING id",
        [company],
      );
      const product = await insert(
        "INSERT INTO retail_products(company_id,code,name) VALUES($1,'A','Shirt') RETURNING id",
        [company],
      );
      const variant = await insert(
        "INSERT INTO retail_product_variants(company_id,product_id,size,sku,barcode) VALUES($1,$2,'M','SHIRT','SACKBASIS-A') RETURNING id",
        [company, product],
      );
      const asset = await insert(
        "INSERT INTO ledger_accounts(company_id,code,name,account_type,opening_balance,opening_balance_side) VALUES($1,'RETAIL-INVENTORY','Stock','Asset',1000007.03,'Dr') RETURNING id",
        [company],
      );
      await client.query(
        "INSERT INTO retail_variant_inventory(company_id,location_id,variant_id,quantity,average_cost) VALUES($1,$2,$3,1000000,1),($1,$4,$3,7,1)",
        [company, location, variant, other],
      );
      await db.transaction(async (tx) => {
        for (let i = 0; i < 30; i++) {
          const before = await lockInventoryRowExact(
            tx,
            company,
            variant,
            location,
          );
          const p = projectSackReceipt(
            before.quantity,
            before.averageCost,
            1,
            "0.001",
            before.exactValue,
          );
          await setSackInventoryQuantity(
            tx,
            company,
            variant,
            location,
            p.quantity,
            p.averageCost,
            "0.001",
          );
        }
        const state = await lockInventoryRowExact(
          tx,
          company,
          variant,
          location,
        );
        expect(state.exactValue).toBe("1000000.030000000000");
        const result = await readSackAwareRetailValue(tx, company, true);
        expect(result.value.toFixed(2)).toBe("1000007.03");
        const report = await retailLocationAssetControl(
          tx,
          company,
          [asset],
          result.locationValues!,
        );
        expect(report.reconciled).toBe(true);
        expect(report.accounts).toHaveLength(1);
        expect(report.accounts[0]).toMatchObject({
          expected: "1000007.03",
          ledger: "1000007.03",
          difference: "0.00",
        });
        expect(report.locations.map((l) => l.value).sort()).toEqual([
          "1000000.03",
          "7.00",
        ]);
        const row = await tx.execute(
          sql`SELECT quantity*average_cost AS projected FROM retail_variant_inventory WHERE company_id=${company} AND location_id=${location}`,
        );
        expect(Number(row.rows[0].projected).toFixed(2)).not.toBe("1000000.03");
      });
    }));
});
