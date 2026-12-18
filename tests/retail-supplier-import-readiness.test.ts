import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import {
  resolveRetailSupplierInvoiceReference,
  retailSupplierCatalogPreviewPolicy,
} from "../client/src/pages/retail/retailSupplierImportTypes";
import { retailSupplierPurchaseSchema } from "../server/services/retail/retail-supplier-purchase/parseRetailSupplierPurchase";

const requestKey = "retail-supplier-00000000-0000-4000-8000-000000000001";

describe("retail supplier import confirmation", () => {
  it("accepts an ordinary import without an external invoice, with a stable generated receipt reference", () => {
    const invoiceReference = resolveRetailSupplierInvoiceReference("  ", false, requestKey);
    expect(invoiceReference).toBe(`AUTO-${requestKey}`);
    expect(resolveRetailSupplierInvoiceReference("", false, requestKey)).toBe(invoiceReference);
    expect(resolveRetailSupplierInvoiceReference("", false, requestKey + "2")).not.toBe(invoiceReference);
    const parsed = retailSupplierPurchaseSchema.parse({
      idempotencyKey: requestKey,
      supplierId: 7,
      locationId: 5,
      invoiceReference,
      invoiceDate: "2026-11-27",
      currency: "USD",
      exchangeRate: "1",
      lines: Array.from({ length: 10 }, (_, index) => ({
        rowNumber: index + 2,
        name: `Coat ${index + 1}`,
        brand: "Brand",
        category: "Coats",
        color: "Black",
        size: "L",
        quantity: 1,
        costPrice: 1,
        sellingPrice: 35,
        imageUrls: [],
      })),
    });
    expect(parsed.invoiceReference).toBe(invoiceReference);
    expect(parsed.lines).toHaveLength(10);
  });

  it("keeps real references and requires an original invoice number for partial deliveries", () => {
    expect(resolveRetailSupplierInvoiceReference(" INV-001 ", false, requestKey)).toBe("INV-001");
    expect(resolveRetailSupplierInvoiceReference(" INV-001 ", true, requestKey)).toBe("INV-001");
    expect(resolveRetailSupplierInvoiceReference(" ", true, requestKey)).toBe("");
  });

  it("does not automatically refetch an unchanged successful catalog preview after invalidation", async () => {
    const client = new QueryClient();
    const queryKey = ["retail-supplier-catalog-preview", 7, ["Coat"]];
    const queryFn = vi.fn(async () => ({ summary: { conflicts: 0 } }));
    const observer = new QueryObserver(client, {
      queryKey,
      queryFn,
      ...retailSupplierCatalogPreviewPolicy,
    });
    const unsubscribe = observer.subscribe(() => undefined);
    try {
      await observer.refetch();
      expect(queryFn).toHaveBeenCalledTimes(1);
      await client.invalidateQueries({ queryKey });
      expect(queryFn).toHaveBeenCalledTimes(1);
      expect(observer.getCurrentResult().isFetching).toBe(false);
      await observer.refetch();
      expect(queryFn).toHaveBeenCalledTimes(2);
    } finally {
      unsubscribe();
      client.clear();
    }
  });
});
