// Extracted from ./registerFactoryDaybookEditRoutesPart2.ts
import type { Response } from "express";
import { isNonEmptyString } from "@shared/typeGuards";
import { db } from "../../../db";
import { factoryContainers, factorySuppliers } from "@shared/schema";
import { and, eq } from "drizzle-orm";
import type { handlePatchFactoryDaybookEntryIdCostEditStep1 } from "./handlePatchFactoryDaybookEntryIdCostEditStep1";

export async function handlePatchFactoryDaybookEntryIdCostEditStep2(
  {
    companyId,
    entry,
  }: Pick<
    Extract<Awaited<ReturnType<typeof handlePatchFactoryDaybookEntryIdCostEditStep1>>, { done: false }>,
    "companyId" | "entry"
  >,
  containerId: number,
  res: Response,
  meta: Record<string, unknown>
) {
  const [container] = await db
    .select()
    .from(factoryContainers)
    .where(and(eq(factoryContainers.id, containerId), eq(factoryContainers.companyId, companyId)));
  if (!container) return { done: true as const, value: res.status(404).json({ message: "Container not found" }) };

  const [materialSupplier] = container.supplierId
    ? await db
        .select({ name: factorySuppliers.name })
        .from(factorySuppliers)
        .where(and(eq(factorySuppliers.id, container.supplierId), eq(factorySuppliers.companyId, companyId)))
    : [];
  const supplierNarrationSuffix = materialSupplier?.name?.trim() ? ` - ${materialSupplier.name.trim()}` : "";

  const beforeJson = JSON.stringify(entry);
  const sourceType: string = isNonEmptyString(meta.sourceType) ? meta.sourceType : entry.txType;
  return { done: false as const, container, supplierNarrationSuffix, beforeJson, sourceType };
}
