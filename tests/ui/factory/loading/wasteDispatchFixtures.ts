/**
 * Waste stock for the Waste Dispatch screens: a Wipers group with one bale and
 * a Rags group with two (3 bales, 150.5 kg, $75 written off in all), and one
 * earlier dispatch.
 */
import type { FakeApi } from "../../fakeApi";
import type { GroupSummary, HistoryResponse, WasteBale } from "@/pages/factory/wastedispatch/optimizedTypes";

export const SUMMARY = "/api/factory/waste-dispatch/summary";
export const HISTORY = "/api/factory/waste-dispatch/history-summary";

function bale(overrides: Partial<WasteBale>): WasteBale {
  return {
    id: 0,
    productId: 0,
    referenceNumber: "",
    productName: "",
    categoryName: "Garbage",
    locationName: "Yard",
    weightKg: 0,
    totalCost: 0,
    ...overrides,
  };
}

export const wiperBale = bale({
  id: 11,
  productId: 1,
  referenceNumber: "WP-0001",
  productName: "Wipers",
  categoryName: "Wiper",
  weightKg: 40,
  totalCost: 20.5,
});
export const shirtsBale = bale({
  id: 21,
  productId: 2,
  referenceNumber: "GB-0021",
  productName: "Rags",
  weightKg: 60.5,
  totalCost: 30,
});
const secondRagBale = bale({
  id: 22,
  productId: 2,
  referenceNumber: "GB-0022",
  productName: "Rags",
  weightKg: 50,
  totalCost: 24.5,
});

export const wipers: GroupSummary = {
  productId: 1,
  productName: "Wipers",
  categoryName: "Wiper",
  baleCount: 1,
  totalWeight: 40,
  totalCost: 20.5,
  avgRate: 0.51,
};
export const rags: GroupSummary = {
  productId: 2,
  productName: "Rags",
  categoryName: "Garbage",
  baleCount: 2,
  totalWeight: 110.5,
  totalCost: 54.5,
  avgRate: 0.49,
};

export const history: HistoryResponse = {
  items: [
    {
      id: 5,
      dispatchNumber: "WD-0005",
      dispatchDate: "2026-11-20",
      notes: "Monthly clear-out",
      totalBales: 12,
      totalWeightKg: 600,
      totalCostWrittenOff: 300,
    },
  ],
  pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
  totals: { bales: 12, weightKg: 600, amount: 300 },
};

export function wasteApi(api: FakeApi): void {
  api.get(SUMMARY, {
    groups: [wipers, rags],
    pagination: { page: 1, limit: 25, total: 2, totalPages: 1 },
    totals: { bales: 3, weight: 150.5, cost: 75 },
  });
  api.get("/api/factory/waste-dispatch/group-bales/:productId", ({ params }) => ({
    bales: params.productId === "1" ? [wiperBale] : [shirtsBale, secondRagBale],
  }));
  api.get("/api/factory/waste-dispatch/select-all", { bales: [shirtsBale, secondRagBale, wiperBale] });
  api.get(HISTORY, history);
  api.get("/api/factory/waste-dispatch/history/:id/bales", {
    bales: [{ id: 100, referenceNumber: "GB-0100", productName: "Rags", weightKg: 50, totalCost: 25 }],
  });
}
