import { type StandaloneRepairSummary } from "./standalone-po-repair-helpers";

/** The summary for a company this repair does not apply to (not a standalone ERP company). */
export function unhandledRepairSummary(): StandaloneRepairSummary {
  return {
    handled: false,
    scannedPOs: 0,
    repairedStandaloneSupplierVouchers: 0,
    normalizedStandaloneParentFreight: 0,
    skipped: [],
    errors: [],
  };
}
