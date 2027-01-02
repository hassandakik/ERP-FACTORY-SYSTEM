import { SP_OFFLOAD_PATHS } from "@/lib/api/spOffloadPaths";
import { offloadText } from "@/i18n/catalog/offload";
import { apiRequest } from "@/lib/queryClient";
import { restoredSalesText } from "./restoredOffloadSalesText";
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

/** The message after an offload: what it did to the POS sales a reversal had made optional, else the plain line. */
export function spOffloadSavedMessage(reply: unknown) {
  return {
    title: offloadText("offload.offloadRecorded"),
    description: restoredSalesText(reply) || offloadText("offload.goodsOtwReversedAnd"),
  };
}

/** Fresh-start goods post through their own endpoint; the request id makes a retry safe. Resolves to the reply. */
export async function postFreshStartOffload(
  { containerId, offloadDate, selectedLocationId, chargeLines }: OffloadEntry,
  clientRequestId: string
): Promise<unknown> {
  const active = chargeLines.filter((charge) => Number(charge.amountUsd) > 0);
  const response = await apiRequest("POST", SP_OFFLOAD_PATHS.goldenCoast, {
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
  return response.json();
}
