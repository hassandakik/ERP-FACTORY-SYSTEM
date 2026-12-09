import { DaybookVoucherPreview } from "../../daybook/DaybookVoucherPreview";
import type { TransactionJournalModel } from "../useTransactionJournalModel";

export function JournalDetailDialog({ model }: { model: TransactionJournalModel }) {
  if (!model.previewTarget) return null;
  return <DaybookVoucherPreview target={model.previewTarget} onClose={model.closePreview} />;
}
