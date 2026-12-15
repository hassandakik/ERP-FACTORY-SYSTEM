/**
 * Fake API data for the Retail POS screens: one store, two in-stock variants,
 * cash and bank tenders, and a cart preview computed the way the server prices
 * a cart (list price × quantity, line then order discount, no tax by default).
 */
import { defined } from "@shared/defined";
import type { FakeApi, FakeRequest } from "../fakeApi";
import type { RetailPosItem, RetailSale } from "@/pages/pos/retailPosTypes";
import type { RetailCartPreview, RetailPricedLinePreview } from "@/pages/pos/retailTypes";
import type { CartRequestLine, CartRequestOrderDiscount } from "@/pages/pos/retailApi";

export const STORE = { id: 5, code: "ST", name: "Downtown Store", city: null, state: null, country: null };

export function retailItem(overrides: Partial<RetailPosItem> = {}): RetailPosItem {
  return {
    variantId: 101,
    productId: 11,
    code: "TS-01",
    name: "Linen Shirt",
    brand: "Coast",
    category: "Tops",
    imageUrls: [],
    color: "Blue",
    size: "M",
    sku: "TS-01-M",
    barcode: "200001",
    price: 25,
    quantity: 4,
    ...overrides,
  };
}

export const SHIRT = retailItem();
export const JEANS = retailItem({
  variantId: 102,
  productId: 12,
  code: "JN-02",
  name: "Slim Jeans",
  category: "Bottoms",
  color: "Black",
  size: "32",
  sku: "JN-02-32",
  barcode: "200002",
  price: 40,
  quantity: 2,
});

export const PAYMENT_ACCOUNTS = {
  ledgers: [{ id: 31, code: "1000", name: "Till Cash", accountType: "Cash" }],
  banks: [{ id: 41, code: "BK1", name: "Main Bank" }],
};

/** Price a cart the way /api/pos/retail/cart-preview does for these fixtures. */
export function priceCart(
  items: CartRequestLine[],
  order: CartRequestOrderDiscount | undefined,
  catalog: RetailPosItem[] = [SHIRT, JEANS],
  discountLimitPercent = 20
): RetailCartPreview {
  const lines = items.map((line) => {
    const item = defined(
      catalog.find((entry) => entry.variantId === line.variantId),
      "...> entry.variantId === line.variantId)"
    );
    const unit = line.priceOverride ?? item.price;
    const gross = unit * line.quantity;
    const discount =
      line.discountType === "percent"
        ? (gross * (line.discountValue ?? 0)) / 100
        : line.discountType === "fixed"
          ? (line.discountValue ?? 0) * line.quantity // a fixed line discount is per unit
          : 0;
    const priced: RetailPricedLinePreview = {
      variantId: line.variantId,
      quantity: line.quantity,
      originalUnitPrice: item.price,
      unitPrice: unit,
      grossUnitPrice: unit,
      lineDiscountAmount: discount,
      lineDiscountType: line.priceOverride != null ? "override" : (line.discountType ?? "none"),
      lineDiscountValue: line.discountValue ?? 0,
      discountReason: null,
      priceOverride: line.priceOverride != null,
      promotionId: null,
      promotionAmount: 0,
      taxAmount: 0,
      lineTotal: gross - discount,
    };
    return priced;
  });
  const listSubtotal = lines.reduce((sum, line) => sum + line.originalUnitPrice * line.quantity, 0);
  const afterLines = lines.reduce((sum, line) => sum + line.lineTotal, 0);
  const orderDiscountAmount =
    order?.type === "percent"
      ? (afterLines * (order.value ?? 0)) / 100
      : order?.type === "fixed"
        ? (order.value ?? 0)
        : 0;
  const subtotal = afterLines - orderDiscountAmount;
  const effectiveDiscountPercent = listSubtotal > 0 ? ((listSubtotal - subtotal) / listSubtotal) * 100 : 0;
  const hasPriceOverride = items.some((line) => line.priceOverride != null);
  const requiresApproval = hasPriceOverride || effectiveDiscountPercent > discountLimitPercent;
  return {
    settings: {
      discountLimitPercent,
      requireManagerApproval: true,
      priceOverrideRequiresApproval: true,
      taxEnabled: false,
      taxLabel: "Tax",
      taxRate: 0,
      taxInclusive: false,
    },
    policy: {
      requiresApproval,
      reasons: [
        ...(hasPriceOverride ? (["price_override"] as const) : []),
        ...(effectiveDiscountPercent > discountLimitPercent ? (["discount_above_limit"] as const) : []),
      ],
      discountLimitPercent,
      isManager: false,
      hasPriceOverride,
      hasManualDiscount: items.some((line) => (line.discountType ?? "none") !== "none"),
      effectiveDiscountPercent,
    },
    pricing: {
      listSubtotal,
      discountTotal: listSubtotal - subtotal,
      subtotal,
      taxAmount: 0,
      totalAmount: subtotal,
      orderDiscountAmount,
      lines: lines,
    },
  };
}

export function completedSale(overrides: Partial<RetailSale> = {}): RetailSale {
  return {
    id: 900,
    locationId: STORE.id,
    status: "completed",
    totalAmount: 50,
    createdAt: "2026-11-30T10:00:00.000Z",
    payments: [],
    items: [],
    ...overrides,
  };
}

/** Register the endpoints the Retail POS sale screen reads. */
export function serveRetailPos(api: FakeApi, items: RetailPosItem[] = [SHIRT, JEANS]): void {
  api.get("/api/locations", [STORE]);
  api.get("/api/pos/retail/payment-accounts", PAYMENT_ACCOUNTS);
  api.get("/api/pos/retail/items", items);
  api.post("/api/pos/retail/cart-preview", ({ body }: FakeRequest) => {
    const request = body as { items: CartRequestLine[]; orderDiscount?: CartRequestOrderDiscount };
    return priceCart(request.items, request.orderDiscount, items);
  });
}

/** A completed two-line sale as /api/pos/retail/sales/search returns it. */
export function returnableSale(overrides: Partial<RetailSale> = {}): RetailSale {
  const line = (id: number, item: RetailPosItem, quantity: number, returnedQuantity = 0) => ({
    id,
    variantId: item.variantId,
    quantity,
    returnedQuantity,
    unitPrice: item.price,
    grossUnitPrice: item.price,
    name: item.name,
    code: item.code,
    color: item.color,
    size: item.size,
    barcode: item.barcode,
    sku: item.sku,
    imageUrls: [],
    brand: item.brand,
  });
  return completedSale({
    id: 812,
    totalAmount: 90,
    customerId: null,
    customerName: null,
    items: [line(1, SHIRT, 2), line(2, JEANS, 1)],
    ...overrides,
  });
}
