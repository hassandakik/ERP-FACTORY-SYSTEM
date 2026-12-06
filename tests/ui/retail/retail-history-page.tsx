/**
 * Fixtures and mount helper for the Retail sales & customer history tests
 * (retail-history-*.test.tsx).
 */
import RetailSalesHistory from "@/pages/retail/RetailSalesHistory";
import type { RetailSale } from "@/pages/pos/retailPosTypes";
import type { RetailCustomerHistory, RetailCustomerSummary } from "@/pages/pos/retailTypes";
import type { FakeApi } from "../fakeApi";
import { renderPage, type RenderedPage, type RenderPageOptions } from "../pageHarness";

export const SEARCH_URL = "/api/pos/retail/sales/search-page";
export const CUSTOMERS_URL = "/api/pos/retail/customers";
export const STORE = { id: 4, code: "STR", name: "Downtown Store", active: true };

export const CUSTOMER: RetailCustomerSummary = {
  id: 9,
  code: "C-009",
  legalName: "Amina Diallo",
  phone: "+221 77 000 0000",
  active: true,
};

/** 2 × 23.00 paid (2.00 line discount) + 1 × 10.00, 6.00 order discount, VAT 6.00, total 50.00. */
export const SALE: RetailSale = {
  id: 1001,
  locationId: 4,
  status: "completed",
  totalAmount: 50,
  createdAt: "2026-11-30T15:00:00Z",
  customerId: 9,
  customerName: "Amina Diallo",
  listSubtotal: 58,
  discountTotal: 6,
  orderDiscountReason: "Loyalty",
  taxEnabled: true,
  taxLabel: "VAT",
  taxAmount: 6,
  approvedByName: "Manager Ama",
  items: [
    {
      id: 1,
      variantId: 50,
      quantity: 2,
      returnedQuantity: 1,
      unitPrice: 20,
      grossUnitPrice: 23,
      lineDiscountAmount: 2,
      lineTotal: 44,
      name: "Linen Shirt",
      code: "LS-1",
      color: "Blue",
      size: "M",
      barcode: "ZR-0001",
      sku: "LS-M",
      imageUrls: [],
      brand: "Zara",
    },
    {
      id: 2,
      variantId: 51,
      quantity: 1,
      returnedQuantity: 0,
      unitPrice: 10,
      name: "Socks",
      code: "SK-1",
      color: "",
      size: "",
      barcode: "ZR-0009",
      sku: null,
      imageUrls: [],
      brand: "",
    },
  ],
};

export const WALK_IN: RetailSale = {
  id: 1002,
  locationId: 4,
  status: "returned",
  totalAmount: 12.5,
  createdAt: "2026-11-29T09:00:00Z",
  customerName: null,
  items: [],
};

export function salesPage(items: RetailSale[] = [SALE, WALK_IN], overrides: Record<string, number> = {}) {
  return {
    items,
    total: items.length,
    page: 1,
    pageSize: 25,
    totalPages: items.length > 0 ? 1 : 0,
    ...overrides,
  };
}

export const CUSTOMER_HISTORY: RetailCustomerHistory = {
  customer: { ...CUSTOMER, createdAt: "2025-01-01T00:00:00Z" },
  sales: [],
  returns: [
    {
      id: 3,
      saleId: 1001,
      refundAmount: 23,
      refundTaxAmount: 3,
      createdAt: "2026-12-01T10:00:00Z",
      items: [
        { id: 1, variantId: 50, productName: "Linen Shirt", color: "Blue", size: "M", quantity: 1, grossUnitPrice: 23 },
      ],
    },
  ],
  exchanges: [
    { id: 4, originalSaleId: 990, newSaleId: 1001, returnId: 2, refundValue: 15.75, createdAt: "2026-11-30T15:00:00Z" },
  ],
  summary: { saleCount: 4, totalSpent: 1234.5, totalRefunded: 23, lastPurchaseAt: "2026-11-30T15:00:00Z" },
};

export function openHistory(options: RenderPageOptions = {}): RenderedPage {
  return renderPage(<RetailSalesHistory />, {
    route: "/retail/history",
    ...options,
    company: { companyType: "retail", ...options.company },
    api: (api: FakeApi) => {
      api.get("/api/locations", [{ id: 0, name: "All" }, STORE]);
      api.get(SEARCH_URL, salesPage());
      api.get(CUSTOMERS_URL, [CUSTOMER]);
      api.get(`${CUSTOMERS_URL}/:id/history`, CUSTOMER_HISTORY);
      options.api?.(api);
    },
  });
}

export function searches(page: RenderedPage) {
  return page.api.callsTo("GET", SEARCH_URL).map((call) => Object.fromEntries(call.query));
}
