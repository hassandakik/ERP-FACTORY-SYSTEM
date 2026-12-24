/** The date column filter of the retail sales history, and the containers PDF leaving received containers out. */
import { describe, expect, it } from "vitest";
import { generateContainersPdf } from "../server/helpers/generateContainersPdf";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";
import { rowInserter } from "./helpers/insertRow";

describe("sales history and containers", () => {
  it("lists the sale dates of the shop in the chosen time zone", () =>
    withFactoryWorld(
      async ({ agent, companyId, locationId, q, userId }) => {
        for (const [key, at] of [
          ["a", "2026-02-01 12:00:00"],
          ["b", "2026-02-01 23:30:00"],
        ]) {
          await q(
            `INSERT INTO retail_pos_sales (company_id, location_id, created_by, idempotency_key, subtotal, total_amount, created_at)
             VALUES ($1, $2, $3, $4, 9.99, 9.99, $5)`,
            [companyId, locationId, userId, `${companyId}-${key}`, at]
          );
        }
        const dates = async (timeZone: string) => {
          const res = await agent
            .get("/api/pos/retail/sales/search-page")
            .query({ headerField: "date", headerSearch: "", timeZone });
          expect(res.status, res.text).toBe(200);
          return res.body;
        };
        expect(await dates("UTC")).toEqual({ values: ["2026-02-01"], nextOffset: null });
        expect((await dates("Asia/Beirut")).values).toEqual(["2026-02-01", "2026-02-02"]);
      },
      { companyType: "retail" }
    ));

  it("leaves containers already offloaded out of the PDF", () =>
    withFactoryWorld(async ({ companyId, one, tag }) => {
      const insert = rowInserter(one);
      const supplier = await insert("suppliers", {
        company_id: companyId,
        code: tag,
        legal_name: "Sea Traders",
        email: "sea@example.com",
      });
      const before = (await generateContainersPdf()).rowCount;
      const container = (number: string, status: string) =>
        insert("containers", {
          company_id: companyId,
          container_number: `${tag}-${number}`,
          supplier_id: supplier,
          status,
          import_date: "2026-02-01",
        });
      await container("1", "OFFLOADED");
      await container("2", "Offloaded");
      await container("3", "OTW");
      expect((await generateContainersPdf()).rowCount).toBe(before + 1);
    }));
});
