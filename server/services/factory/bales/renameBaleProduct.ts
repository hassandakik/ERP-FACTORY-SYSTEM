import { db } from "../../../db";
import { factoryBaleProducts } from "@shared/schema";
import { and, eq } from "drizzle-orm";
import { logAudit } from "../../helpers/auditHelpers";
import { correctFactoryBaleTx } from "../factory-stock-writes/factoryBaleDetailWrites";

interface RenameBaleProductInput {
  bale: { productId: number | null; productName: string | null };
  name: string;
  companyId: number;
  id: number;
  userId: string;
  sessionUsername: string | undefined;
}

export function renameBaleProduct({ bale, name, companyId, id, userId, sessionUsername }: RenameBaleProductInput) {
  return db.transaction(async (tx) => {
    if (bale.productId) {
      await tx
        .update(factoryBaleProducts)
        .set({ name: name.trim(), updatedAt: new Date() })
        .where(and(eq(factoryBaleProducts.id, bale.productId), eq(factoryBaleProducts.companyId, companyId)));
    }

    await correctFactoryBaleTx(tx, { companyId, baleId: id }, { productName: name.trim() });

    await logAudit(
      {
        userId,
        username: sessionUsername || userId,
        companyId,
        action: "update",
        tableName: "bales",
        recordId: id,
        recordIdentifier: `Bale #${id}`,
        changes: { productName: { old: bale.productName, new: name.trim() } },
      },
      tx
    );
  });
}
