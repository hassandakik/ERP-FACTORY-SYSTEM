/**
 * Factory and Properties routes used to pick their company with their own
 * `factoryCompanyId || currentCompanyId`. They now use resolveActiveCompanyId, which
 * must pick the same company there, and must never let the pinned Factory company
 * leak into an ERP route.
 */
import type { Request } from "express";
import { describe, expect, it } from "vitest";
import { resolveActiveCompanyId } from "../server/routes/helpers/resolveActiveCompanyId";

const FACTORY = 7;
const ERP = 3;

function request(originalUrl: string, session: { factoryCompanyId?: number | null; currentCompanyId?: number | null }) {
  const part: Pick<Request, "originalUrl" | "path"> & { session: object } = {
    originalUrl,
    path: originalUrl.split("?", 1)[0],
    session,
  };
  return part as Request;
}

const PINNED = [
  "/api/factory/bales",
  "/api/factory/bales?companyId=99",
  "/api/properties/rentals",
  "/API/Factory/bales",
];
/** One address of every route file that used to choose the company itself. */
const CONVERTED = [
  "/api/factory/bale-products/5",
  "/api/factory/bales/5/status",
  "/api/factory/bales/stock-entry-history/export-pdf",
  "/api/factory/contacts/5",
  "/api/factory/containers/5/post-offload-charges",
  "/api/factory/customer-orders/5",
  "/api/factory/customer-orders/5/bales/bulk-import",
  "/api/factory/customer-orders/5/loading-list/priority-scan-config",
  "/api/factory/customers/5/statement/export-excel",
  "/api/factory/daybook",
  "/api/factory/daybook/5/cost-edit",
  "/api/factory/daybook/entry/5/void",
  "/api/factory/finalized-sale-returns/orders/5",
  "/api/factory/financial-snapshot",
  "/api/factory/fx-agent-wallets/5/statement",
  "/api/factory/intelligence-suite/stock-aging/details",
  "/api/factory/location-inventory/export/all",
  "/api/factory/monthly-production-matrix/export-bales",
  "/api/factory/production-position-planner/2026-03-01",
  "/api/factory/production-target-bonuses/checkout/manual-payments/5/reverse",
  "/api/factory/raw-stock/post-offload/readiness",
  "/api/factory/raw-stock/recalc/historical-replay/adjustments/5/valuation-basis",
  "/api/factory/raw-stock/recalc/partial-offload-scan",
  "/api/factory/raw-stock/supplier-rate/recompute",
  "/api/factory/shipping-container-docs/5",
  "/api/factory/stock-query-report",
  "/api/factory/suppliers/5/bulk-fx-prefetch",
  "/api/factory/suppliers/fx-diagnostic/repair",
  "/api/factory/transporters/5",
  "/api/factory/v3/loads/5",
  "/api/factory/v5/proforma-with-loading",
  "/api/factory/v5/stock-allocation",
  "/api/factory/waste-dispatch/history/5/bales",
  "/api/factory/workers/attendance-report",
];
const ERP_ROUTES = [
  "/api/vouchers",
  "/api/factory/containers/5/documents",
  "/api/containers/5/freight",
  "/api/factoryx",
];

describe("resolveActiveCompanyId", () => {
  it.each([...PINNED, ...CONVERTED])("uses the pinned company on %s, then the selected one", (url) => {
    expect(resolveActiveCompanyId(request(url, { factoryCompanyId: FACTORY, currentCompanyId: ERP }))).toBe(FACTORY);
    expect(resolveActiveCompanyId(request(url, { currentCompanyId: ERP }))).toBe(ERP);
    expect(resolveActiveCompanyId(request(url, { factoryCompanyId: null, currentCompanyId: null }))).toBeNull();
  });

  it.each(ERP_ROUTES)("never uses the pinned Factory company on %s", (url) => {
    expect(resolveActiveCompanyId(request(url, { factoryCompanyId: FACTORY, currentCompanyId: ERP }))).toBe(ERP);
    expect(resolveActiveCompanyId(request(url, { factoryCompanyId: FACTORY }))).toBeNull();
  });
});
