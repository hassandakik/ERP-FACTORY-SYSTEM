import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import express, { type NextFunction, type Request, type Response } from "express";
import request from "supertest";
import { db } from "../server/db";
import { getInventoryPage } from "../server/services/inventory/inventoryQueryService";
import { registerCommonInventoryPerformanceRoutes } from "../server/routes/location/commonInventoryPerformanceRoutes";
import { registerInventoryListRoutes } from "../server/routes/inventory/inventoryListRoutes";
import { companies, inventory, locations, stockCategories, stockItems } from "../shared/schema";

vi.mock("../server/auth", () => ({
  requireAuth: (_req: Request, _res: Response, next: NextFunction) => next(),
  requireNonPOS: (_req: Request, _res: Response, next: NextFunction) => next(),
}));

const runId = `icf-${Date.now()}`;
let companyId = 0;
let categoryId = 0;
let secondCategoryId = 0;
let firstItemId = 0;
let secondItemId = 0;
let uncategorizedItemId = 0;

beforeAll(async () => {
  const [company] = await db.insert(companies).values({ code: runId, name: runId, baseCurrency: "USD" }).returning();
  companyId = company.id;

  const [firstLocation, secondLocation] = await db
    .insert(locations)
    .values([
      { companyId, code: `${runId}-A`, name: "Location A" },
      { companyId, code: `${runId}-B`, name: "Location B" },
    ])
    .returning();

  const [firstCategory, secondCategory] = await db
    .insert(stockCategories)
    .values([
      { companyId, name: "SUMMER #1" },
      { companyId, name: "SUMMER #2" },
    ])
    .returning();
  categoryId = firstCategory.id;
  secondCategoryId = secondCategory.id;

  const [firstItem, secondItem, uncategorizedItem] = await db
    .insert(stockItems)
    .values([
      { companyId, code: "A", name: "Shirts", uom: "BALE", categoryId },
      { companyId, code: "B", name: "Dresses", uom: "BALE", categoryId: secondCategoryId },
      { companyId, code: "C", name: "Uncategorized", uom: "BALE", categoryId: null },
    ])
    .returning();
  firstItemId = firstItem.id;
  secondItemId = secondItem.id;
  uncategorizedItemId = uncategorizedItem.id;

  const stock = (stockItemId: number, locationId: number, quantity: number) => ({
    companyId,
    stockItemId,
    locationId,
    quantity: String(quantity),
    averageRate: "2",
    totalValue: String(quantity * 2),
  });
  await db
    .insert(inventory)
    .values([
      stock(firstItemId, firstLocation.id, 3),
      stock(firstItemId, secondLocation.id, 4),
      stock(secondItemId, firstLocation.id, 5),
      stock(uncategorizedItemId, secondLocation.id, 6),
    ]);
});

afterAll(async () => {
  if (!companyId) return;
  await db.delete(inventory).where(eq(inventory.companyId, companyId));
  await db.delete(stockItems).where(eq(stockItems.companyId, companyId));
  await db.delete(stockCategories).where(eq(stockCategories.companyId, companyId));
  await db.delete(locations).where(eq(locations.companyId, companyId));
  await db.delete(companies).where(eq(companies.id, companyId));
});

describe("View All Stock inventory category metadata", () => {
  it("returns category metadata through the paginated HTTP route used by View All Stock", async () => {
    const app = express();
    app.use((req, _res, next) => {
      Object.assign(req, { session: { currentCompanyId: companyId }, user: { role: "Admin" } });
      next();
    });
    // Match application registration order: the performance route handles
    // requests with page before the generic inventory route is reached.
    registerCommonInventoryPerformanceRoutes(app);
    registerInventoryListRoutes(app);

    const response = await request(app).get("/api/inventory?page=1&pageSize=5000").expect(200);
    expect(response.body.pageSize).toBe(5000);
    expect(response.body.total).toBe(4);
    expect(response.body.data).toMatchObject([
      { stockItemId: firstItemId, categoryId, categoryName: "SUMMER #1", locationName: "Location A" },
      { stockItemId: firstItemId, categoryId, categoryName: "SUMMER #1", locationName: "Location B" },
      { stockItemId: secondItemId, categoryId: secondCategoryId, categoryName: "SUMMER #2" },
      { stockItemId: uncategorizedItemId, categoryId: null, categoryName: null },
    ]);
    expect(response.body.data.map((row: { quantity: string }) => Number(row.quantity))).toEqual([3, 4, 5, 6]);

    const second = await request(app).get("/api/inventory?page=2&pageSize=2").expect(200);
    expect(second.body.totalPages).toBe(2);
    expect(second.body.data).toMatchObject([
      { stockItemId: secondItemId, categoryId: secondCategoryId, categoryName: "SUMMER #2" },
      { stockItemId: uncategorizedItemId, categoryId: null, categoryName: null },
    ]);
  });

  it("returns the assigned category for each location and keeps uncategorized stock on subsequent pages", async () => {
    const first = await getInventoryPage(companyId, { page: 1, pageSize: 2 });
    const second = await getInventoryPage(companyId, { page: 2, pageSize: 2 });

    expect(first.total).toBe(4);
    expect(first.totalPages).toBe(2);
    expect(first.data).toMatchObject([
      { stockItemId: firstItemId, categoryId, categoryName: "SUMMER #1", locationName: "Location A" },
      { stockItemId: firstItemId, categoryId, categoryName: "SUMMER #1", locationName: "Location B" },
    ]);
    expect(second.data).toMatchObject([
      { stockItemId: secondItemId, categoryId: secondCategoryId, categoryName: "SUMMER #2" },
      { stockItemId: uncategorizedItemId, categoryId: null, categoryName: null },
    ]);
    expect(first.data.map((row) => Number(row.quantity))).toEqual([3, 4]);
    expect(second.data.map((row) => Number(row.totalValue))).toEqual([10, 12]);
  });
});
