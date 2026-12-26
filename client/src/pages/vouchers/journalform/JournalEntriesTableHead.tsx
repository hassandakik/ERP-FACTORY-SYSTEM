import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog } from "@/i18n/catalog/vouchers";
// Extracted from ./JournalEntriesEditorSection.tsx: the column headings of the journal grid.
const HEADING = "px-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide";

export function JournalEntriesTableHead() {
  const { t } = useModuleTranslation(vouchersCatalog);
  return (
    <thead className="bg-muted/40">
      <tr className="h-9">
        <th className={`text-start ${HEADING} w-[10%]`}>DR/CR</th>
        <th className={`text-start ${HEADING} w-[35%]`}>{t("vouchers.account")}</th>
        <th className={`text-end ${HEADING} w-[20%]`}>{t("vouchers.amount")}</th>
        <th className={`text-start ${HEADING} w-[28%]`}>{t("vouchers.narration2")}</th>
        <th className="w-[7%]">
          <span className="sr-only">{t("vouchers.remove2")}</span>
        </th>
      </tr>
    </thead>
  );
}
