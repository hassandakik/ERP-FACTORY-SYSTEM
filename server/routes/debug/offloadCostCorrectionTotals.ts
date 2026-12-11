import { db } from "../../db";
import { sumMoney, type MoneyInput } from "../../lib/money";
import {
  readOffloadCostCorrectionOptions,
  readOffloadCostCorrections,
} from "../../services/containers/closedOffloadCostCorrection";

type CostCorrections = Awaited<ReturnType<typeof readOffloadCostCorrections>>;
type ChargeVoucher = { voucherNumber: string; totalAmount: MoneyInput };

const MANAGEMENT_COST_ROLES = ["Admin", "Owner", "Developer"];

/** Live landing charges per voucher prefix plus their dated management cost corrections. */
export async function readCorrectedChargeTotals(
  companyId: number,
  offloadId: number,
  containerNumber: string,
  chargeVouchers: readonly ChargeVoucher[]
) {
  const costCorrections = await readOffloadCostCorrections(db, companyId, offloadId);
  const sumByPrefix = (prefix: string) =>
    sumMoney(
      chargeVouchers
        .filter((v) => v.voucherNumber.startsWith(`${prefix}-${containerNumber}-`))
        .map((v) => v.totalAmount)
    ).plus(sumMoney(costCorrections.filter((c) => c.payload.prefix === prefix).map((c) => c.payload.delta)));
  return { costCorrections, sumByPrefix };
}

/** The correction options (management roles only) and the net corrected delta. */
export async function costCorrectionView(
  role: string,
  companyId: number,
  offloadId: number,
  costCorrections: CostCorrections
) {
  return {
    managementCostCorrection: MANAGEMENT_COST_ROLES.includes(role)
      ? await readOffloadCostCorrectionOptions(companyId, offloadId)
      : null,
    managementCostDelta: sumMoney(costCorrections.map((c) => c.payload.delta)).toFixed(2),
  };
}

export async function readLinkedCostCorrectionView(role: string, companyId: number, offloadId: number) {
  return costCorrectionView(role, companyId, offloadId, await readOffloadCostCorrections(db, companyId, offloadId));
}
