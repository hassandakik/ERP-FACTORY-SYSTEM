import type { UseStockEntryTabSubmissionOptions } from "./useStockEntryTabSubmission";
import { printLabels } from "./StockEntryPrinting";
import { printPendingBales } from "./printPendingBales";

type SubmissionInput = Pick<
  UseStockEntryTabSubmissionOptions,
  | "modeApiRequest"
  | "selectedLocationId"
  | "cart"
  | "productionPositionByProduct"
  | "entryDate"
  | "selectedCustomerId"
  | "selectedLogoId"
> & { pending?: boolean; pendingRequest: React.RefObject<string | null> };
export async function submitStockEntry({
  pending,
  pendingRequest,
  modeApiRequest,
  selectedLocationId,
  cart,
  productionPositionByProduct,
  entryDate,
  selectedCustomerId,
  selectedLogoId,
}: SubmissionInput) {
  if (pending && !pendingRequest.current) pendingRequest.current = crypto.randomUUID();
  return modeApiRequest("POST", pending ? "/api/factory/stock-entry/pending" : "/api/factory/stock-entry", {
    ...(pending ? { pending: true, pendingRequestId: pendingRequest.current } : {}),
    erpLocationId: parseInt(selectedLocationId),
    items: cart.map((item) => ({
      productId: item.productId,
      qty: item.qty,
      weightPerBaleKg: item.weightPerBaleKg,
      finalizedBy: item.finalizedBy,
      ...(pending ? { overrideLogoId: item.overrideLogoId } : {}),
      productionPositionId: productionPositionByProduct[item.productId] ?? null,
    })),
    entryDate,
    customerId: selectedCustomerId !== "none" ? parseInt(selectedCustomerId) : null,
    logoId: selectedLogoId,
  });
}

type PrintResult = Pick<
  UseStockEntryTabSubmissionOptions,
  "cart" | "baleProducts" | "selectedLogoId" | "modeApiRequest" | "toast"
> & {
  data: {
    pending?: boolean;
    bales: Parameters<typeof printLabels>[0] & Parameters<typeof printPendingBales>[0];
    autoPriorityAllocations?: Parameters<typeof printLabels>[7];
    automaticPriorityModeEnabled?: boolean;
  };
  defaultLogo?: "H&M";
  preOpenedWindowsRef: Parameters<typeof printLabels>[6];
  pendingRequest: React.RefObject<string | null>;
};
export function printEntryResult({
  data,
  defaultLogo,
  cart,
  baleProducts,
  selectedLogoId,
  modeApiRequest,
  toast,
  preOpenedWindowsRef,
  pendingRequest,
}: PrintResult) {
  if (data.pending) {
    printPendingBales(data.bales, preOpenedWindowsRef.current);
    preOpenedWindowsRef.current = null;
    pendingRequest.current = null;
  } else
    void printLabels(
      data.bales,
      cart,
      baleProducts,
      selectedLogoId,
      modeApiRequest,
      toast,
      preOpenedWindowsRef,
      data.autoPriorityAllocations ?? [],
      data.automaticPriorityModeEnabled === true,
      defaultLogo
    );
}
