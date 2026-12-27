import { db } from "../../../db";
import { and, eq } from "drizzle-orm";
import { factoryBaleProducts, factoryBales } from "@shared/schema";
import { editableProductBalesScope, syncLinkedBaleProductName } from "./syncLinkedBaleProductName";

interface RenameProductAndItsBalesInput {
  item: { id: number; newName: string };
  companyId: number;
}

export function renameProductAndItsBales({ item, companyId }: RenameProductAndItsBalesInput) {
  return db.transaction(async (tx) => {
    const scope = and(eq(factoryBaleProducts.id, item.id), eq(factoryBaleProducts.companyId, companyId));
    const [existing] = await tx.select().from(factoryBaleProducts).where(scope).for("update");
    if (!existing) return undefined;
    const [product] = await tx
      .update(factoryBaleProducts)
      .set({ name: item.newName, updatedAt: new Date() })
      .where(scope)
      .returning();
    if (product && product.name !== existing.name) {
      await tx
        .update(factoryBales)
        .set({ productName: product.name, updatedAt: new Date() })
        .where(editableProductBalesScope(product.id, companyId));
      await syncLinkedBaleProductName(tx, product, product.name);
    }
    return product;
  });
}
