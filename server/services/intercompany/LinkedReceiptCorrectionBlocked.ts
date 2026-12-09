/** Known, safe-to-display business conflicts. Do not turn unexpected
 * database, authorization or posting errors into an inventory verdict. */
export class LinkedReceiptCorrectionBlocked extends Error {
  constructor(
    readonly code:"LINKED_RECEIPT_CANONICAL_BALANCE" | "LINKED_RECEIPT_SHORTAGE_SETTLEMENT",
    message:string,
  ) {
    super(message);
    this.name="LinkedReceiptCorrectionBlocked";
  }
}
