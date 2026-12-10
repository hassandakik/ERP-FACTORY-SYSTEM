// Extracted from ./factoryDaybookRoutes.ts
import { isRowIntegrityValid } from "../../../services/factory/daybook-source-integrity/daybookSourceIntegrity";
import type { factoryDaybookRoutesStep } from "./factoryDaybookRoutesStep";

type FactoryDaybookStepValues = Extract<Awaited<ReturnType<typeof factoryDaybookRoutesStep>>, { done: false }>;

export function filterFactoryDaybookRows({
  daybookRows,
  validVoucherIds,
  validSourceIds,
  voucherLiveDataMap,
  voucherOptionalMap,
  enrichOffloadNarration,
}: Pick<
  FactoryDaybookStepValues,
  | "daybookRows"
  | "validVoucherIds"
  | "validSourceIds"
  | "voucherLiveDataMap"
  | "voucherOptionalMap"
  | "enrichOffloadNarration"
>) {
  return daybookRows
    .filter((r) => {
      // Voucher check uses live-data maps from block 1b (supports description/amount refresh).
      if (r.referenceTable === "vouchers" && r.referenceId != null) {
        return validVoucherIds.has(r.referenceId);
      }
      // All other source-backed types: registry-driven validity check.
      return isRowIntegrityValid(r, validSourceIds);
    })
    .map((r) => {
      if (r.referenceTable === "vouchers" && r.referenceId != null) {
        const live = voucherLiveDataMap.get(r.referenceId);
        return {
          ...r,
          optional: voucherOptionalMap.get(r.referenceId) ?? false,
          // Always use live voucher description and amount so edits reflect immediately
          ...(live
            ? {
                description: live.description,
                amountCurrency: live.amountCurrency,
                amountUsd: live.amountUsd,
                fxRateToUsd: live.fxRateToUsd,
                voucherNumber: live.voucherNumber,
                effectiveDate: live.effectiveDate ?? r.effectiveDate ?? null,
              }
            : {}),
        };
      }
      return {
        ...r,
        optional: false,
        description:
          r.txType === "OFFLOAD_RAW_STOCK" ? enrichOffloadNarration(r.description, r.referenceId) : r.description,
      };
    });
}

export type FilteredDaybookRow = ReturnType<typeof filterFactoryDaybookRows>[number];
