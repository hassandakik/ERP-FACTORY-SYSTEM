import { customerProformaLines, factoryBaleProducts } from "@shared/schema";
import { eq } from "drizzle-orm";
import { db } from "../../../db";
import { toMoney } from "../../../lib/money";

/** Sets every line that has no fixed price to its product's current price; products without one leave the line alone. */
export async function repriceProformaLines(
  companyId: number,
  proformaId: number,
  priceField: "productionPrice" | "sellingPrice"
) {
  const lines = await db.select().from(customerProformaLines).where(eq(customerProformaLines.proformaId, proformaId));
  if (!lines.length) return { updated: 0, skipped: 0 };

  const products = await db.select().from(factoryBaleProducts).where(eq(factoryBaleProducts.companyId, companyId));
  const priceByArticleCode = new Map<string, string>();
  for (const product of products) {
    const price = product[priceField];
    if (product.articleCode && price && toMoney(price).toNumber() > 0) {
      priceByArticleCode.set(product.articleCode.toLowerCase(), String(price));
    }
  }

  let updated = 0;
  let skipped = 0;
  let fixed = 0;
  for (const line of lines) {
    if (line.priceFixed) {
      fixed++;
      continue;
    }
    const newPrice = priceByArticleCode.get((line.articleCode || "").toLowerCase());
    if (newPrice) {
      await db
        .update(customerProformaLines)
        .set({ pricePerBale: newPrice })
        .where(eq(customerProformaLines.id, line.id));
      updated++;
    } else {
      skipped++;
    }
  }
  return { updated, skipped, fixed };
}
