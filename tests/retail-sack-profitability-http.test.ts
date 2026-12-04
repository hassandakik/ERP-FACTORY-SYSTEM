import { describe, expect, it } from "vitest";
import type { IncomingMessage } from "node:http";
import ExcelJS from "exceljs";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";
import { retailSackPosFixture } from "./helpers/retailSackPosFixture";
import type { SackProfitReport } from "../shared/retailSackProfitability";

const path = "/api/retail/sack-profitability";
function asBinary(
  stream: IncomingMessage,
  done: (error: Error | null, data?: Buffer) => void,
) {
  const chunks: Buffer[] = [];
  stream.on("data", (part: Buffer) => chunks.push(Buffer.from(part)));
  stream.on("end", () => done(null, Buffer.concat(chunks)));
  stream.on("error", done);
}

describe("Online Retail sack profitability HTTP report and download", () => {
  it("uses the same filtered POS evidence for the report, full workbook and location-scoped readers", () =>
    withFactoryWorld(async (w) => {
      const f = await retailSackPosFixture(w);
      const first = await f.make("A", "200", 200);
      const second = await f.make("B", "10", 10, "Jeans");
      const outside = await f.make("C", "20", 10, "Coat");
      await f.offload([first, second]);
      expect(
        (await f.sell("profit-report", first.batches[0].variantId, 120)).status,
      ).toBe(201);

      const filters = { sackIds: [first.id, second.id].join(","), limit: 1 };
      const res = await w.agent.get(path).query(filters);
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      const report: SackProfitReport = res.body;
      expect(report.total).toBe(2);
      expect(report.rows).toHaveLength(1);
      expect(report.summary).toMatchObject({
        originalQuantity: 210,
        soldQuantity: 120,
        remainingQuantity: 90,
        originalCost: "210.00",
        salesRevenue: "600.00",
        costOfGoodsSold: "120.00",
        grossProfit: "480.00",
        remainingCost: "90.00",
        grossMarginPct: "80.00",
        sellThroughPct: "57.14",
      });
      const detailed = await w.agent.get(path).query({ sackId: first.id });
      expect(detailed.body.summary).toMatchObject({
        grossProfit: "480.00",
        sellThroughPct: "60.00",
        remainingCost: "80.00",
      });
      expect(detailed.body.items[0]).toMatchObject({
        sackId: first.id,
        grossProfit: "480.00",
      });

      const downloaded = await w.agent
        .get(path + "/export")
        .query({ ...filters, offset: 1, itemLimit: 1 })
        .buffer(true)
        .parse(asBinary);
      expect(downloaded.status).toBe(200);
      expect(downloaded.headers["content-type"]).toContain(
        "spreadsheetml.sheet",
      );
      expect(downloaded.headers["content-disposition"]).toContain(".xlsx");
      const book = new ExcelJS.Workbook();
      await book.xlsx.load(downloaded.body);
      const rows = book.getWorksheet("Sacks")!.getSheetValues();
      const sheetJson = JSON.stringify(rows);
      expect(sheetJson).toContain(w.tag + "-B-A");
      expect(sheetJson).toContain(w.tag + "-B-B");
      expect(sheetJson).not.toContain(w.tag + "-B-C");
      expect(
        JSON.stringify(
          book.getWorksheet("Items by location")!.getSheetValues(),
        ),
      ).toContain("Jeans");
      expect(
        JSON.stringify(book.getWorksheet("Summary")!.getSheetValues()),
      ).toContain("480");

      const stockPath = "/api/retail/sack-location-inventory";
      const stockFilters = {
        sackIds: [first.id, second.id].join(","),
        locationId: f.mainId,
        status: "available",
        limit: 1,
      };
      const stock = await w.agent.get(stockPath).query(stockFilters);
      expect(stock.status).toBe(200);
      expect(stock.body.rows).toHaveLength(1);
      expect(stock.body.summary).toMatchObject({
        remainingQuantity: 90,
        remainingValue: "90.000000",
      });
      const stockFile = await w.agent
        .get(stockPath + "/export")
        .query({ ...stockFilters, offset: 1 })
        .buffer(true)
        .parse(asBinary);
      expect(stockFile.status).toBe(200);
      const stockBook = new ExcelJS.Workbook();
      await stockBook.xlsx.load(stockFile.body);
      const cells = JSON.stringify(
        stockBook.worksheets.map((sheet) => sheet.getSheetValues()),
      );
      expect(cells).toContain(w.tag + "-B-A");
      expect(cells).toContain(w.tag + "-B-B");
      expect(cells).not.toContain(w.tag + "-B-C");
      const member = await w.agentFor("View Only");
      expect((await member.get(path).query({ sackId: first.id })).status).toBe(
        200,
      );
      const deny = async (feature: string, enabled: boolean) =>
        w.q(
          "INSERT INTO role_feature_permissions(company_id,role,feature_key,enabled) VALUES ($1,'View Only',$2,$3) ON CONFLICT(company_id,role,feature_key) DO UPDATE SET enabled=EXCLUDED.enabled",
          [w.companyId, feature, enabled],
        );
      await deny("exp_excel", false);
      expect((await member.get(path)).status).toBe(200);
      expect((await member.get(path + "/export")).status).toBe(403);
      await deny("exp_excel", true);
      for (const field of [
        "mod_analytics",
        "fld_cost_price",
        "fld_profit_margin",
      ]) {
        await deny(field, false);
        expect((await member.get(path)).status).toBe(403);
        expect((await member.get(path + "/export")).status).toBe(403);
        await deny(field, true);
      }
      const pos = await w.agentFor("POS");
      expect((await pos.get(path)).status).toBe(403);
      expect((await pos.get(path + "/export")).status).toBe(403);
      await w.q(
        "UPDATE user_company_roles SET assigned_location_id=$3 WHERE user_id=$1 AND company_id=$2",
        [w.userId, w.companyId, f.mainId],
      );
      const atShop = await w.agent.get(path);
      expect(atShop.status).toBe(200);
      expect(atShop.body.total).toBe(2);
      expect(
        atShop.body.rows.map((row: { sackId: number }) => row.sackId),
      ).not.toContain(outside.id);
      expect(
        (
          await w.agent
            .get(path + "/export")
            .query({ locationId: w.locationId })
        ).status,
      ).toBe(403);
      expect(
        (await w.agent.get(path).query({ companyId: w.companyId + 100000 }))
          .status,
      ).toBe(403);
      expect(
        (await w.agent.get(path).query({ importFrom: "2026-02-30" })).status,
      ).toBe(400);
    }));
});
