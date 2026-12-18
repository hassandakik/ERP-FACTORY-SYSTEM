import { type FactoryCorrection, type Operation } from "./reverseSubmittedSackTx";

export function isBookedFactoryDraft(operation: Operation, verifiedFactory: FactoryCorrection | undefined) {
  return (
    !!verifiedFactory &&
    operation.operationType === "sack_intake_draft" &&
    operation.metadata.sourceType === "factory" &&
    (operation.metadata.status === "awaiting_receipt" || operation.metadata.status === "reversed")
  );
}
