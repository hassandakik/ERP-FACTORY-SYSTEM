import { DaybookVoucherPreview } from "../../daybook/DaybookVoucherPreview";
import { CrossCompanyVoucherPreview } from "./CrossCompanyVoucherPreview";
import type { TransactionJournalModel } from "../useTransactionJournalModel";

export function JournalDetailDialog({ model }: { model: TransactionJournalModel }) {
  const target = model.previewTarget;
  if (!target) return null;
  if (target.companyId !== model.activeCompanyId)
    return (
      <CrossCompanyVoucherPreview
        key={`${model.activeCompanyId}:${target.companyId}:${target.id}`}
        target={target}
        activeCompanyId={model.activeCompanyId}
        onClose={model.closePreview}
        onOpenOwnerDaybook={model.openPreviewOwnerDaybook}
      />
    );
  return <DaybookVoucherPreview target={target} onClose={model.closePreview} />;
}
