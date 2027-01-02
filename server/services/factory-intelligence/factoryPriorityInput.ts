import { z } from "zod";
import { emptyQuery, type RequestSchemas } from "../../lib/validateRequest";

// client/src/pages/factory/factorysettings/AutomaticPriorityPrintingCard.tsx sends { enabled }.
export const automaticPriorityModeInput = {
  query: emptyQuery,
  body: z.strictObject({ enabled: z.boolean() }),
} satisfies RequestSchemas;

const productIds = z.array(z.number().int().positive().max(2147483647)).max(20000).optional();

// NonBalePriorityManager sends one of two independent company product lists.
// Double sticker selection is a human-operated factory print setting, excluded from connector tool activation.
export const nonBalePriorityItemsInput = {
  query: emptyQuery,
  body: z.strictObject({
    selectedIds: productIds,
    doubleStickerIds: productIds,
    doubleStickerExcludedIds: productIds,
    doubleStickerColorSlugs: z
      .array(
        z
          .string()
          .regex(/^[a-z0-9][a-z0-9-]*$/)
          .nullable()
      )
      .max(20000)
      .optional(),
  }),
} satisfies RequestSchemas;

export const INITIAL_FACTORY_FEATURES = {
  dashboardEnabled: true,
  kpisEnabled: true,
  profitabilityEnabled: true,
  alertsEnabled: true,
  supplierScoringEnabled: true,
  mixOptimizerEnabled: true,
  traceabilityEnabled: true,
  balePhotosEnabled: true,
  wasteTrackingEnabled: true,
  cashflowEnabled: true,
  rolesEnabled: true,
  netProfitEnabled: true,
  productionSummaryEnabled: true,
  supplierReportEnabled: true,
  supplierStatementEnabled: true,
} as const;
