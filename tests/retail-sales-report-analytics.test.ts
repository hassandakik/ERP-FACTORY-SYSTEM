import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { eq } from "drizzle-orm";
import { db, pool } from "../server/db";
import * as schema from "../shared/schema";
import { cleanupTestData, closeTestServer, seedTestData, type TestContext } from "./setup";

const PREFIX = "retailsalesreport";
const DATE = "2026-11-30";
let ctx: TestContext;
let agent: ReturnType<typeof request.agent>;
let companyCode: string;
let variantId: number;
let cashSaleId: number;
let creditSaleId: number;

describe("Retail native sales in the Sales Report and Analytics", () => {
  beforeAll(async () => {
    ctx = await seedTestData(PREFIX);
    const [company] = await db.update(schema.companies).set({ companyType: "retail" })
      .where(eq(schema.companies.id, ctx.companyId)).returning({ code: schema.companies.code });
    companyCode = company.code;
    await db.insert(schema.userLocations).values([
      { userId: ctx.userId, companyId: ctx.companyId, locationId: ctx.locationId },
      { userId: ctx.userId, companyId: ctx.companyId, locationId: ctx.location2Id },
    ]);
    const [product] = await db.insert(schema.retailProducts).values({
      companyId: ctx.companyId, name: "Report style", code: "RSR-STYLE", category: "Shirts",
    }).returning({ id: schema.retailProducts.id });
    const [variant] = await db.insert(schema.retailProductVariants).values({
      companyId: ctx.companyId, productId: product.id, color: "Blue", size: "M",
      barcode: "RSR-BLUE-M", sellingPrice: "999", cost: "999",
    }).returning({ id: schema.retailProductVariants.id });
    variantId = variant.id;

    // Historical checkout snapshots deliberately differ from today's catalog
    // prices. These sales have no sales_items rows or legacy sales vouchers.
    async function insertSale(key: string, locationId: number, status: string, credit: boolean) {
      const createdAt = new Date(DATE + "T12:00:00Z");
      const [sale] = await db.insert(schema.retailPosSales).values({
        companyId: ctx.companyId, locationId, createdBy: ctx.userId,
        idempotencyKey: key, status, createdAt, totalAmount: "20",
        subtotal: "18", taxAmount: "2", customerName: credit ? "Credit customer" : "Walk-in",
      }).returning({ id: schema.retailPosSales.id });
      await db.insert(schema.retailPosSaleItems).values({
        companyId: ctx.companyId, saleId: sale.id, variantId,
        quantity: "2", originalUnitPrice: "10", unitPrice: "9", grossUnitPrice: "10",
        lineTotal: "20", taxAmount: "2", unitCost: "4", createdAt,
      });
      await db.insert(schema.retailPosPayments).values({
        companyId: ctx.companyId, locationId, saleId: sale.id,
        createdBy: ctx.userId, idempotencyKey: key + "-payment",
        method: credit ? "credit" : "cash", amount: "20",
        ledgerAccountId: credit ? null : ctx.cashAccountId, createdAt,
      });
      return sale.id;
    }
    cashSaleId = await insertSale("report-cash-sale", ctx.locationId, "completed", false);
    creditSaleId = await insertSale("report-credit-sale", ctx.location2Id, "completed", true);
    await insertSale("report-canceled-sale", ctx.locationId, "canceled", false);
    agent = request.agent(ctx.app);
    expect((await agent.post("/api/auth/login").send({
      username: PREFIX + "_testuser", password: "testpassword123",
    })).status).toBe(200);
    expect((await agent.post("/api/auth/set-company").send({ companyId: ctx.companyId })).status).toBe(200);
  }, 120_000);

  afterAll(async () => {
    if (ctx) {
      for (const table of ["retail_pos_payments", "retail_pos_sale_items", "retail_pos_sales",
        "retail_product_variants", "retail_products"]) {
        await pool.query(`DELETE FROM ${table} WHERE company_id = $1`, [ctx.companyId]);
      }
      await cleanupTestData(PREFIX);
    }
    closeTestServer();
  }, 120_000);

  const period = { startDate: DATE, endDate: DATE };

  it("includes only completed retail sales in compact summaries, using stored prices and costs, excluding tax", async () => {
    const response = await agent.get("/api/sales-report/summary").query({ ...period, mergeView: true });
    expect(response.status).toBe(200);
    expect(response.body.totals).toMatchObject({
      totalSales: 36, totalCost: 16, costProfit: 20,
      totalConfiguredCost: 40, configuredProfit: -4, itemCount: 2, totalQty: 4,
    });
    expect(response.body.groups).toHaveLength(1);
    expect(response.body.groups[0]).toMatchObject({ dateKey: DATE, hasMixedSales: true });

    const split = await agent.get("/api/sales-report/summary").query({ ...period, mergeView: false });
    expect(split.status).toBe(200);
    expect(split.body.groups).toHaveLength(2);
    expect(split.body.groups).toEqual(expect.arrayContaining([
      expect.objectContaining({ isCreditSale: true, totalSales: 18 }),
      expect.objectContaining({ isCreditSale: false, totalSales: 18 }),
    ]));
    const location = await agent.get("/api/sales-report/summary").query({
      ...period, locationIds: String(ctx.locationId), search: "Report style",
    });
    expect(location.status).toBe(200);
    expect(location.body.totals.totalSales).toBe(18);
    const outside = await agent.get("/api/sales-report/summary").query({
      startDate: "2026-12-01", endDate: "2026-12-01",
    });
    expect(outside.status).toBe(200);
    expect(outside.body.totals.totalSales).toBe(0);
  });

  it("matches detail/export rows and authorized all-company summary/raw routes", async () => {
    const raw = await agent.get("/api/sales-report").query(period);
    expect(raw.status).toBe(200);
    expect(raw.body).toHaveLength(2);
    expect(raw.body).toEqual(expect.arrayContaining([
      expect.objectContaining({
        voucherNumber: "RETAIL-SALE-" + cashSaleId, stockItemCode: "RSR-BLUE-M",
        stockItemId: -variantId, totalSales: expect.any(String), isCreditSale: false,
      }),
      expect.objectContaining({ voucherNumber: "RETAIL-SALE-" + creditSaleId, isCreditSale: true }),
    ]));
    expect(raw.body.reduce((sum: number, row: { totalSales: string }) => sum + Number(row.totalSales), 0)).toBe(36);
    const all = await agent.get("/api/dashboard/sales-report-all/summary").query({
      ...period, companyFilter: companyCode, mergeView: true,
    });
    expect(all.status).toBe(200);
    expect(all.body.totals.totalSales).toBe(36);
    const allRaw = await agent.get("/api/dashboard/sales-report-all").query({
      ...period, companyFilter: companyCode,
    });
    expect(allRaw.status).toBe(200);
    expect(allRaw.body).toHaveLength(2);
    expect(allRaw.body.every((row: { companyId: number }) => row.companyId === ctx.companyId)).toBe(true);
  });

  it("shows matching location/credit summaries and individual retail transactions in Analytics", async () => {
    const summary = await agent.get("/api/financial/sales").query(period);
    expect(summary.status).toBe(200);
    expect(summary.body).toEqual(expect.arrayContaining([
      expect.objectContaining({ locationId: ctx.locationId, totalSales: 18, totalQuantity: 2, totalTransactions: 1 }),
      expect.objectContaining({ locationId: -1, totalSales: 18, totalQuantity: 2, totalTransactions: 1 }),
    ]));
    const cash = await agent.get(`/api/financial/sales/${ctx.locationId}/transactions`).query(period);
    expect(cash.status).toBe(200);
    expect(cash.body).toEqual([expect.objectContaining({
      voucherNumber: "RETAIL-SALE-" + cashSaleId, totalAmount: 18, totalQuantity: 2,
      itemCount: 1, paymentAccountName: "Cash Account",
    })]);
    const credit = await agent.get("/api/financial/sales/-1/transactions").query(period);
    expect(credit.status).toBe(200);
    expect(credit.body).toEqual([expect.objectContaining({
      voucherNumber: "RETAIL-SALE-" + creditSaleId, totalAmount: 18,
      paymentAccountName: "Customer Credit Account", customerName: "Credit customer",
    })]);
  });
});
