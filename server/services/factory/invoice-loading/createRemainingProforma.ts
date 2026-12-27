import { db } from "../../../db";
import { customerProformas, customerProformaLines } from "@shared/schema";

interface CreateRemainingProformaInput {
  companyId: number;
  inv: { customerId: number; destination: string | null };
  proformaName: string;
  summary: {
    lines: {
      lineId: number;
      articleCode: string;
      productName: string;
      invoiceQty: number;
      invoiceWeight: number;
      alreadyLoaded: number;
      currentSessionLoaded: number;
      remaining: number;
      pricePerBale: string;
    }[];
  };
  pendingLines: {
    lineId: number;
    articleCode: string;
    productName: string;
    invoiceQty: number;
    invoiceWeight: number;
    alreadyLoaded: number;
    currentSessionLoaded: number;
    remaining: number;
    pricePerBale: string;
  }[];
}

export function createRemainingProforma({
  companyId,
  inv,
  proformaName,
  summary,
  pendingLines,
}: CreateRemainingProformaInput) {
  return db.transaction(async (tx) => {
    const [proforma] = await tx
      .insert(customerProformas)
      .values({
        companyId,
        customerId: inv.customerId,
        name: proformaName,
        destination: inv.destination,
        isActive: true,
      })
      .returning();

    // Build lines from the original invoice order lines
    const originalLines = summary.lines;
    const lineValues = pendingLines.map((pl) => {
      const orig = originalLines.find((l) => l.articleCode === pl.articleCode);
      return {
        proformaId: proforma.id,
        articleCode: pl.articleCode,
        productName: pl.productName,
        quantity: pl.remaining,
        pricePerBale: orig?.pricePerBale ?? "0",
        productionPricePerBale: "0",
        pricingMode: "per_bale" as const,
        pricePerKg: null as string | null,
      };
    });

    await tx.insert(customerProformaLines).values(lineValues);
    return proforma;
  });
}
