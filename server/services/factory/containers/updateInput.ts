import { factoryContainers } from "@shared/schema";
import type { ContainerPatch } from "../../../routes/factory/containers/containerPatchFields";

export type ExistingContainer = typeof factoryContainers.$inferSelect;

export function needsGoodsFx(updateData: ContainerPatch, existing: ExistingContainer) {
  return (
    updateData.currencyCode ||
    updateData.ratePerKg ||
    updateData.fxRateSource ||
    (updateData.fxRateToUsd !== undefined && (updateData.fxRateSource || existing.fxRateSource || "auto") === "manual")
  );
}
