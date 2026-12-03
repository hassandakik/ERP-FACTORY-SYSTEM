/** Sales Report detail rows: one row per sold line, with its cost and configured (Hassan's) price. */
export const line = (
  id: number,
  voucherId: number,
  stockItemId: number,
  name: string,
  location: [number, string] | null,
  qty: number,
  sell: number,
  cost: number,
  configured: number,
  over: Record<string, unknown> = {}
) => ({
  id,
  voucherId,
  voucherNumber: `SV-${String(voucherId).padStart(4, "0")}`,
  voucherDate: "2026-11-28",
  locationId: location?.[0] ?? null,
  locationName: location?.[1] ?? null,
  stockItemId,
  stockItemCode: `SI-${stockItemId}`,
  stockItemName: name,
  quantity: String(qty),
  actualSellingPrice: String(sell),
  configuredSellingPrice: String(configured),
  costPrice: String(cost),
  totalSales: String(qty * sell),
  totalCost: String(qty * cost),
  totalConfiguredCost: qty * configured,
  costProfit: String(qty * (sell - cost)),
  costProfitPercentage: cost ? ((sell - cost) / cost) * 100 : 0,
  configuredProfit: qty * (sell - configured),
  configuredProfitPercentage: configured ? ((sell - configured) / configured) * 100 : 0,
  customerName: "Walk-in",
  createdAt: "2026-11-28T10:00:00.000Z",
  ...over,
});

const DOWNTOWN: [number, string] = [5, "Downtown Store"];
const AIRPORT: [number, string] = [6, "Airport Kiosk"];

/** Shirts sell at both stores; jeans sell at a loss against Hassan's price. */
export const SALES = [
  line(1, 41, 101, "Linen Shirt", DOWNTOWN, 2, 50, 30, 45),
  line(2, 41, 102, "Slim Jeans", DOWNTOWN, 1, 70, 60, 80),
  line(3, 42, 101, "Linen Shirt", AIRPORT, 3, 55, 30, 45, { isCreditSale: true, customerName: "Diallo Trading" }),
];
