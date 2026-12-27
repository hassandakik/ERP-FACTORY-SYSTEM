import { db } from "../../../../db";
import { factorySuppliers, factorySupplierScoreSnapshots } from "@shared/schema";
import { and, eq } from "drizzle-orm";
import {
  factorySupplierHistoryCountsTx,
  FACTORY_SUPPLIER_HAS_HISTORY_MESSAGE,
  FACTORY_SUPPLIER_HAS_HISTORY_CODE,
} from "./suppliersHelpers";
import { toMoney } from "../../../../lib/money";
import { logAudit } from "../../../../routes/helpers/_helpers";

interface DeleteFactorySupplierInput {
  id: number;
  companyId: number;
  userId: string;
  sessionUsername: string | undefined;
}

export function deleteFactorySupplier({ id, companyId, userId, sessionUsername }: DeleteFactorySupplierInput) {
  return db.transaction(async (tx) => {
    const [supplier] = await tx
      .select()
      .from(factorySuppliers)
      .where(and(eq(factorySuppliers.id, id), eq(factorySuppliers.companyId, companyId)))
      .for("update");
    if (!supplier) return { status: 404 as const, body: { message: "Supplier not found" } };

    const history = await factorySupplierHistoryCountsTx(tx, companyId, id);
    const opening = toMoney(supplier.openingBalance);
    const blockers = Object.entries(history).filter(([, count]) => count > 0);
    if (blockers.length > 0 || !opening.isZero()) {
      return {
        status: 409 as const,
        body: {
          message: FACTORY_SUPPLIER_HAS_HISTORY_MESSAGE,
          code: FACTORY_SUPPLIER_HAS_HISTORY_CODE,
          history: {
            ...Object.fromEntries(blockers),
            ...(opening.isZero() ? {} : { opening: opening.toFixed() }),
          },
        },
      };
    }

    const snapshots = await tx
      .delete(factorySupplierScoreSnapshots)
      .where(
        and(eq(factorySupplierScoreSnapshots.companyId, companyId), eq(factorySupplierScoreSnapshots.supplierId, id))
      )
      .returning({ id: factorySupplierScoreSnapshots.id });
    await tx
      .delete(factorySuppliers)
      .where(and(eq(factorySuppliers.id, id), eq(factorySuppliers.companyId, companyId)));
    await logAudit(
      {
        userId,
        username: sessionUsername || "unknown",
        companyId,
        action: "delete",
        tableName: "factory_suppliers",
        recordId: supplier.id,
        recordIdentifier: supplier.name,
        changes: {
          supplier: { old: supplier },
          scoreSnapshotsRemoved: { new: snapshots.length },
          reason: { new: "permanent delete (no history)" },
        },
      },
      tx
    );
    return { status: 200 as const, body: { message: "Supplier permanently deleted" } };
  });
}
