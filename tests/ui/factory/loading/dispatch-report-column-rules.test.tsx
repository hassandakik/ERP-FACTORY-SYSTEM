import { expect, it } from "vitest";
import { applyLoadedColumnHeaders } from "@shared/loadedColumnHeaders";
import {
  dispatchArticleColumns,
  dispatchBaleColumns,
  dispatchReportScope,
  type DispatchArticleRow,
} from "@/pages/factory/dispatchReportTableColumns";
import type { Report } from "@/pages/factory/useFactoryLoadingDispatchReportStateTypes";

it("finds late article matches without mistaking an unknown expected quantity for zero", () => {
  const columns = dispatchArticleColumns;
  const articles: DispatchArticleRow[] = Array.from({ length: 531 }, (_, i) => ({
    articleCode: `A${i}`,
    productName: i > 528 ? "HMD Children's" : "Other",
    expectedQty: i === 530 ? null : 0,
    scannedQty: 1,
    missingQty: null,
    extraQty: 0,
    matchedQty: 0,
    expectedWeightKg: null,
    scannedWeightKg: 45.125,
    status: "Unplanned",
  }));
  expect(
    applyLoadedColumnHeaders(
      articles,
      {
        filters: { expected: { mode: "include", values: [null] } },
        conditions: { article: { operator: "contains", value: "children's" } },
      },
      columns.values,
      columns.kinds
    ).map((row) => row.articleCode)
  ).toEqual(["A530"]);
  expect(articles[530].expectedQty).toBeNull();
  expect(articles[529].expectedQty).toBe(0);
});

it("orders numeric truck and weight fields without changing barcode identity or leading zeros", () => {
  const columns = dispatchBaleColumns;
  const rows = [
    { baleId: 2, baleReference: "00002", articleCode: "A", productName: "X", weightKg: 45.125, dispatchNumber: 10 },
    { baleId: 1, baleReference: "00001", articleCode: "A", productName: "X", weightKg: 45.5, dispatchNumber: 2 },
    { baleId: 3, baleReference: "00003", articleCode: "B", productName: "Y", weightKg: 44.9, dispatchNumber: 1 },
  ];
  expect(
    applyLoadedColumnHeaders(
      rows,
      {
        filters: {},
        conditions: { kg: { operator: "gte", value: "45.125" } },
        sort: { field: "trip", direction: "asc" },
      },
      columns.values,
      columns.kinds
    ).map((row) => row.baleReference)
  ).toEqual(["00001", "00002"]);
});

it("distinguishes loading, route/company, trip, and signed closure revision", () => {
  const identity = {
    source: "CLOSURE",
    loading: { orderId: 1 },
    trip: { id: "5" },
    closure: { id: "2", revision: 1 },
  } as Report;
  const first = dispatchReportScope(identity, "company:1");
  expect(dispatchReportScope({ ...identity, generatedAt: "later" }, "company:1")).toBe(first);
  expect(dispatchReportScope(identity, "company:2")).not.toBe(first);
  expect(dispatchReportScope({ ...identity, loading: { ...identity.loading, orderId: 2 } }, "company:1")).not.toBe(
    first
  );
  expect(dispatchReportScope({ ...identity, trip: null }, "company:1")).not.toBe(first);
  expect(dispatchReportScope({ ...identity, closure: { ...identity.closure!, revision: 2 } }, "company:1")).not.toBe(
    first
  );
});
