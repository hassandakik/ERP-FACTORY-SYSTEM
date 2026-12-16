import type { ContainerOffloadData, ContainerCharge } from "./offloadDialogTypes";

interface ChargeInputs {
  containerData?: ContainerOffloadData;
  duties: string;
  transportFees: string;
  additionalCharges: ContainerCharge[];
  spDutiesAmount: string;
  spTransportAmount: string;
  isSpCompany: boolean;
}
export function offloadChargeSummary(
  {
    containerData,
    duties,
    transportFees,
    additionalCharges,
    spDutiesAmount,
    spTransportAmount,
    isSpCompany,
  }: ChargeInputs,
  linkedTrade: boolean,
  totalBales: number
) {
  let poChargesTotal = 0;
  if (containerData?.charges && Array.isArray(containerData.charges)) {
    containerData.charges.forEach((charge) => {
      const amount = parseFloat(String(charge.amount ?? "0"));
      if (amount > 0) poChargesTotal += amount;
    });
  }

  if (linkedTrade && containerData?.container?.chargesTotal != null)
    poChargesTotal = Number(containerData.container.chargesTotal);

  const erpManualCharges =
    parseFloat(duties || "0") +
    parseFloat(transportFees || "0") +
    additionalCharges.reduce((sum, charge) => sum + parseFloat(String(charge.amount ?? "0")), 0);

  const spManualCharges = parseFloat(spDutiesAmount || "0") + parseFloat(spTransportAmount || "0");

  const manualCharges = isSpCompany ? spManualCharges : erpManualCharges;
  const totalCharges = manualCharges + poChargesTotal;
  const additionalCostPerBale = totalBales > 0 ? totalCharges / totalBales : 0;

  return { poChargesTotal, manualCharges, totalCharges, additionalCostPerBale };
}
