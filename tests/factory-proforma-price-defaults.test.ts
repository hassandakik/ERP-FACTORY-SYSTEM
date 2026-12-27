import { describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import { loadProformaPriceDefaults } from "../server/services/factory/customer-proformas/proformaPriceDefaults";

type PriceExecutor = Parameters<typeof loadProformaPriceDefaults>[0];

describe("Factory proforma scoped pricing defaults", () => {
  it("matches case, whitespace, catalog aliases, and agreements with no catalog product", async () => {
    const executor: PriceExecutor = {
      execute: vi.fn().mockImplementation(async () => ({
        rows: [
          { source: "catalog", article_code: " ccr ", product_code: "P-1", price: "95.00" },
          { source: "agreed", article_code: "CCR", product_code: null, price: "80.00" },
          { source: "agreed", article_code: "AGREED-ONLY", product_code: null, price: "60.00" },
        ],
      })),
    };
    const result = await loadProformaPriceDefaults(executor, { companyId: 1, customerId: 2, destination: "JNAH" });
    expect(result.get("CCR")).toEqual({ agreedPrice: "80.00", sellingPrice: "95.00" });
    expect(result.get("P-1")).toEqual({ agreedPrice: "80.00", sellingPrice: "95.00" });
    expect(result.get("AGREED-ONLY")).toEqual({ agreedPrice: "60.00" });
  });

  it("does not allow a saved zero placeholder to suppress a catalog selling price", async () => {
    const executor: PriceExecutor = {
      execute: vi.fn().mockImplementation(async () => ({
        rows: [
          { source: "catalog", article_code: "A", product_code: "P", price: "85.00" },
          { source: "agreed", article_code: "A", product_code: null, price: "0.00" },
        ],
      })),
    };
    const result = await loadProformaPriceDefaults(executor, { companyId: 1, customerId: 2, destination: "JNAH" });
    expect(result.get("A")).toEqual({ agreedPrice: undefined, sellingPrice: "85.00" });
  });

  it("scopes both sources to the company and agreements to the selected customer and destination", async () => {
    let compiled: ReturnType<PgDialect["sqlToQuery"]> | undefined;
    const executor: PriceExecutor = {
      execute: vi.fn().mockImplementation(async (statement: Parameters<PgDialect["sqlToQuery"]>[0]) => {
        compiled = new PgDialect().sqlToQuery(statement);
        return { rows: [] };
      }),
    };
    await loadProformaPriceDefaults(executor, { companyId: 9, customerId: 417, destination: " jnah " });
    expect(compiled?.params).toEqual([9, 9, 417, "JNAH"]);
    expect(compiled?.sql).toContain("deleted_at IS NULL");
    expect(compiled?.sql).not.toContain("FROM customer_price_lists");
  });

  it("keeps legacy customer-wide agreements when a proforma has no destination", async () => {
    let params: unknown[] = [];
    let query = "";
    const executor: PriceExecutor = {
      execute: vi.fn().mockImplementation(async (statement: Parameters<PgDialect["sqlToQuery"]>[0]) => {
        const compiled = new PgDialect().sqlToQuery(statement);
        params = compiled.params;
        query = compiled.sql;
        return { rows: [{ source: "agreed", article_code: "A", product_code: null, price: "75.00" }] };
      }),
    };
    const result = await loadProformaPriceDefaults(executor, { companyId: 9, customerId: 417 });
    expect(params).toEqual([9, 9, 417]);
    expect(query).toContain("FROM customer_price_lists");
    expect(query).not.toContain("FROM customer_destination_price_lists");
    expect(result.get("A")).toEqual({ agreedPrice: "75.00" });
  });
});
