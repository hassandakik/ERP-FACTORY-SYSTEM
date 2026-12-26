import type { TransferImportMutationsInput } from "@/pages/vouchers/stock-transfer-form/useTransferImportMutations";
import type { TransferRevisionApprovalInput } from "@/pages/vouchers/stock-transfer-form/useTransferRevisionApproval";
import type { TransferSaveInput } from "@/pages/vouchers/stock-transfer-form/useTransferSaveMutation";

export type TransferWriteInputs = TransferSaveInput & TransferRevisionApprovalInput & TransferImportMutationsInput;

/** Loads the form's three write hooks together, after the caller has set the build flags and reset modules. */
export async function loadTransferWriteHooks() {
  const { useTransferSaveMutation } = await import("@/pages/vouchers/stock-transfer-form/useTransferSaveMutation");
  const { useTransferRevisionApproval } =
    await import("@/pages/vouchers/stock-transfer-form/useTransferRevisionApproval");
  const { useTransferImportMutations } =
    await import("@/pages/vouchers/stock-transfer-form/useTransferImportMutations");
  return function useTransferWrites(inputs: TransferWriteInputs) {
    const stockTransferMutation = useTransferSaveMutation(inputs);
    const approveRevisionMutation = useTransferRevisionApproval(inputs);
    return { stockTransferMutation, approveRevisionMutation, ...useTransferImportMutations(inputs) };
  };
}
