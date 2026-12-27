import { db } from "../../db";
import { fixedAssets } from "@shared/schema";
import { and, eq, isNull, sql } from "drizzle-orm";
import { toMoney } from "../../lib/money";
import {
  FIXED_ASSET_HAS_OPENING_MESSAGE,
  FIXED_ASSET_HAS_OPENING_CODE,
  FIXED_ASSET_HAS_ENTRIES_MESSAGE,
  FIXED_ASSET_HAS_ENTRIES_CODE,
} from "./fixedAssetRules";
import { logAudit } from "../../routes/helpers/_helpers";
import { buildAuditChanges } from "../audit";

interface DeleteFixedAssetInput {
  id: number;
  companyId: number;
  userId: string;
  sessionUsername: string | undefined;
}

export function deleteFixedAsset({ id, companyId, userId, sessionUsername }: DeleteFixedAssetInput) {
  return db.transaction(async (tx) => {
    const [asset] = await tx
      .select()
      .from(fixedAssets)
      .where(and(eq(fixedAssets.id, id), eq(fixedAssets.companyId, companyId), isNull(fixedAssets.deletedAt)))
      .for("update");
    if (!asset) return { status: 404 as const, body: { message: "Fixed asset not found" } };
    if (!toMoney(asset.openingBalance).isZero()) {
      return {
        status: 409 as const,
        body: { message: FIXED_ASSET_HAS_OPENING_MESSAGE, code: FIXED_ASSET_HAS_OPENING_CODE },
      };
    }
    const entryCheck = await tx.execute<{ cnt: string } & Record<string, unknown>>(
      sql`SELECT COUNT(*)::text AS cnt FROM voucher_entries WHERE fixed_asset_id = ${id}`
    );
    if (Number(entryCheck.rows[0]?.cnt ?? 0) > 0) {
      return {
        status: 409 as const,
        body: { message: FIXED_ASSET_HAS_ENTRIES_MESSAGE, code: FIXED_ASSET_HAS_ENTRIES_CODE },
      };
    }
    const [deleted] = await tx
      .update(fixedAssets)
      .set({ deletedAt: new Date(), active: false })
      .where(eq(fixedAssets.id, id))
      .returning();
    await logAudit(
      {
        userId,
        username: sessionUsername || "unknown",
        companyId,
        action: "delete",
        tableName: "fixed_assets",
        recordId: deleted.id,
        recordIdentifier: deleted.name,
        changes: buildAuditChanges(asset, deleted, ["code", "name", "category", "purchaseAmount", "active"]),
      },
      tx
    );
    return { status: 200 as const, body: { message: "Fixed asset deleted successfully" } };
  });
}
