import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { toCsv } from "../server/services/retail/retailVariantReports";

const server = readFileSync(resolve(process.cwd(), "server/routes/pos/retailSalesHistoryExport.ts"), "utf8");
const registry = readFileSync(resolve(process.cwd(), "server/routes/pos/retailCustomerRoutes.ts"), "utf8");
const actions = readFileSync(resolve(process.cwd(), "client/src/pages/retail/RetailHistoryActions.tsx"), "utf8");
const hook = readFileSync(resolve(process.cwd(), "client/src/pages/retail/useRetailSalesHistoryExport.ts"), "utf8");

describe("Retail sale-history CSV export contract", () => {
  it("registers an authenticated company-scoped export", () => {
    expect(server).toContain('"/api/pos/retail/sales/export.csv", requireAuth');
    expect(server).toContain("requireRetailCompany(req, res)");
    expect(registry).toContain("registerRetailSalesHistoryExport(app)");
  });

  it("uses all search filters without the live search endpoint's 50/500 hit caps", () => {
    expect(server).toContain("filters.customerId");
    expect(server).toContain("filters.locationId");
    expect(server).toContain("filters.receipt");
    expect(server).toContain("filters.barcode");
    expect(server).toContain("filters.search");
    expect(server).toContain("exists(");
    expect(server).toContain("lt(retailPosSales.id, beforeId)");
    expect(server).toContain(".limit(PAGE_SIZE)");
    expect(server).not.toContain(".limit(500)");
    expect(server).toContain("rows.length > MAX_EXPORT_ROWS");
  });

  it("uses the shared file download and exports submitted filters, not unsubmitted edits", () => {
    expect(hook).toContain("downloadFromUrl(");
    expect(hook).toContain('exportFileName("retail-sales-history", "csv"');
    expect(hook).toContain("Object.entries(submittedFilters ?? {})");
    expect(actions).toContain("useRetailSalesHistoryExport(submitted, customer)");
    expect(actions).toContain('kind="csv"');
  });

  it("keeps dangerous spreadsheet formulas as text in CSV", () => {
    const csv = toCsv([{ customer: '=HYPERLINK("bad")' }], [{ key: "customer", label: "Customer" }]);
    expect(csv).toContain("'=HYPERLINK");
  });
});
