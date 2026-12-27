import { db } from "../../../db";
import { factoryCategories, factoryBaleProducts } from "@shared/schema";
import { eq } from "drizzle-orm";

export async function loadWasteProducts(companyId: number) {
  const allCategories = await db.select().from(factoryCategories).where(eq(factoryCategories.companyId, companyId));
  const wasteCategories = allCategories.filter((c) => {
    const name = (c.name || "").toLowerCase();
    return name.includes("garbage") || name.includes("wiper");
  });
  const wasteCategoryIds = new Set(wasteCategories.map((c) => c.id));

  const allProducts = await db.select().from(factoryBaleProducts).where(eq(factoryBaleProducts.companyId, companyId));
  const wasteProductIds = new Set(
    allProducts
      .filter((p) => {
        if (p.categoryId && wasteCategoryIds.has(p.categoryId)) return true;
        if (p.articleCode?.startsWith("HMD16") || p.articleCode?.startsWith("H&M16")) return true;
        return false;
      })
      .map((p) => p.id)
  );
  return { wasteProductIds, wasteCategories, allProducts, allCategories };
}
