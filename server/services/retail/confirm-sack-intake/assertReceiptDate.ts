import { companyBusinessDate } from "../../accounting/companyBusinessDate";
import { companyClosedThroughTx } from "../../accounting/voucherCorrectionHelpers";
import { ensureFirstRetailSupplierOpeningTx } from "../retail-sack-custody/ensureFirstRetailSupplierOpeningTx";
import { type SackIntakeForConfirmation } from "./receiptConfirmationChecks";

export async function assertReceiptDate({ tx, companyId, meta, adopt, actor }: SackIntakeForConfirmation) {
  const today = await companyBusinessDate(companyId, tx);
  const date = meta.invoiceDate;
  if (date > today) throw new Error("Receipt date cannot be in the future");
  const closedThrough = await companyClosedThroughTx(tx, companyId);
  if (closedThrough && !adopt && date <= closedThrough)
    throw new Error("Receipt date is in a closed accounting period");
  const opening = await ensureFirstRetailSupplierOpeningTx(tx, companyId, date, today, actor);
  if (date < opening) throw new Error("Receipt date precedes Retail inventory opening");
}
