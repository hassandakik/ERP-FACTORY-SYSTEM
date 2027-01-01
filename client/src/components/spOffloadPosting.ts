import { SP_OFFLOAD_PATHS } from "@/lib/api/spOffloadPaths";
import { apiRequest } from "@/lib/queryClient";
import type { ChargeLine } from "./spOffloadDialogTypes";

export function chargePaymentAccountKey(charge: ChargeLine): string {
  return charge.creditBankAccountId
    ? `bank-${charge.creditBankAccountId}`
    : charge.creditLedgerAccountId
      ? `ledger-${charge.creditLedgerAccountId}`
      : "";
}

export function withChargePaymentAccount(charge: ChargeLine, value: string): ChargeLine {
  const [kind, id] = value.split("-");
  return {
    ...charge,
    creditBankAccountId: kind === "bank" ? id : "",
    creditLedgerAccountId: kind === "ledger" ? id : "",
  };
}

interface OffloadEntry {
  containerId: number;
  offloadDate: string;
  selectedLocationId: string;
  chargeLines: ChargeLine[];
}

export function postSpOffload({ containerId, offloadDate, selectedLocationId, chargeLines }: OffloadEntry) {
  return apiRequest("POST", SP_OFFLOAD_PATHS.offload, {
    containerId,
    offloadDate,
    locationId: selectedLocationId,
    chargeLines: chargeLines.filter((c) => parseFloat(c.amountUsd || "0") > 0),
  });
}

/** Fresh-start goods post through their own endpoint; the request id makes a retry safe. */
export function postFreshStartOffload(
  { containerId, offloadDate, selectedLocationId, chargeLines }: OffloadEntry,
  clientRequestId: string
) {
  const active = chargeLines.filter((charge) => Number(charge.amountUsd) > 0);
  return apiRequest("POST", SP_OFFLOAD_PATHS.goldenCoast, {
    clientRequestId,
    containerId,
    locationId: Number(selectedLocationId),
    offloadDate,
    charges: active.map((charge) => {
      const [kind, id] = chargePaymentAccountKey(charge).split("-");
      return {
        chargeType: charge.chargeType === "duty" || charge.chargeType === "transport" ? charge.chargeType : "other",
        description: charge.description,
        amountUsd: charge.amountUsd,
        fundingAccount: { kind, id: Number(id) },
      };
    }),
  });
}
