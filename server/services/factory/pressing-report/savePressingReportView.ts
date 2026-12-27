import { db } from "../../../db";
import { factoryPressingSavedViews } from "@shared/schema";
import { and, eq } from "drizzle-orm";
import type { QueryCtx } from "./factoryPressingReportConditions";

interface SavePressingReportViewInput {
  body: {
    isDefault: boolean;
    name: string;
    mode: "detailed" | "condensed";
    filters: {
      status: "active" | "all" | "voided";
      search?: string | undefined;
      userId?: string | undefined;
      shiftId?: number | undefined;
      to?: string | undefined;
      articleCode?: string | undefined;
      weightKg?: number | undefined;
      machineId?: number | undefined;
      from?: string | undefined;
      fromTime?: string | undefined;
      toTime?: string | undefined;
    };
    visibleColumns: (
      | "status"
      | "shiftId"
      | "confirmedAt"
      | "articleCode"
      | "referenceNumber"
      | "bales"
      | "weightKg"
      | "productName"
      | "deviceCapturedAt"
      | "productionDate"
      | "operatorName"
      | "machineName"
      | "secondsSincePrevious"
      | "firstScanAt"
      | "lastScanAt"
    )[];
  };
  ctx: QueryCtx;
}

export function savePressingReportView({ body, ctx }: SavePressingReportViewInput) {
  return db.transaction(async (tx) => {
    if (body.isDefault) {
      await tx
        .update(factoryPressingSavedViews)
        .set({ isDefault: false, updatedAt: new Date() })
        .where(
          and(eq(factoryPressingSavedViews.companyId, ctx.companyId), eq(factoryPressingSavedViews.userId, ctx.userId))
        );
    }
    const [record] = await tx
      .insert(factoryPressingSavedViews)
      .values({
        companyId: ctx.companyId,
        userId: ctx.userId,
        name: body.name,
        reportMode: body.mode,
        filters: body.filters,
        visibleColumns: body.visibleColumns,
        isDefault: body.isDefault,
      })
      .onConflictDoUpdate({
        target: [factoryPressingSavedViews.companyId, factoryPressingSavedViews.userId, factoryPressingSavedViews.name],
        set: {
          reportMode: body.mode,
          filters: body.filters,
          visibleColumns: body.visibleColumns,
          isDefault: body.isDefault,
          updatedAt: new Date(),
        },
      })
      .returning();
    return record;
  });
}
