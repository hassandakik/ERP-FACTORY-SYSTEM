import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
import { formatUsd } from "@/lib/moneyDisplay";
import { erpEndpoints } from "@/lib/api/erpEndpoints";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import { companyDataKey, frontendQueryPolicies } from "@/lib/frontendDataArchitecture";
import { DataTable } from "@/components/ui/data-table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { offloadDetailCatalog } from "@/i18n/catalog/offload-detail";
import { sumRows } from "@/lib/sumRows";

type JournalEntry = {
  id: number;
  accountName: string | null;
  debitAmount: string | null;
  creditAmount: string | null;
};

/** Read the existing journal with the same company-scoped endpoint as Daybook. */
export function OffloadReceiptJournal({ companyId, journalId }: { companyId: number; journalId: number }) {
  const { t } = useModuleTranslation(offloadDetailCatalog);
  const { selectedCompany } = useCompany();
  const [open, setOpen] = useState(false);
  const sameCompany = companyId === selectedCompany?.id;
  const { data, isPending, isError } = useQuery<JournalEntry[]>({
    queryKey: companyDataKey(erpEndpoints.voucherEntries(journalId), companyId, "offload-receipt-journal"),
    enabled: sameCompany && open,
    ...frontendQueryPolicies.live,
  });

  if (!sameCompany) return null;

  return (
    <details className="rounded-md border p-4" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="cursor-pointer font-medium">{uiLabel("offloadAccountingJournal")}</summary>
      {open && isPending && <p role="status">{uiLabel("loadingJournal")}</p>}
      {open && isError && <p role="status">{uiLabel("journalNotAvailable")}</p>}
      {open && data && (
        <DataTable
          aria-label={t("offload-detail.offloadAccounting")}
          rows={data}
          rowKey={(entry) => entry.id}
          columns={[
            {
              id: "account",
              header: t("offload-detail.account"),
              cell: (entry) => entry.accountName ?? t("offload-detail.accountEntry"),
            },
            {
              id: "debit",
              header: t("offload-detail.debit"),
              numeric: true,
              cell: (entry) => formatUsd(Number(entry.debitAmount ?? 0)),
              total: (rows) => formatUsd(sumRows(rows, (entry) => entry.debitAmount)),
            },
            {
              id: "credit",
              header: t("offload-detail.credit"),
              numeric: true,
              cell: (entry) => formatUsd(Number(entry.creditAmount ?? 0)),
              total: (rows) => formatUsd(sumRows(rows, (entry) => entry.creditAmount)),
            },
          ]}
        />
      )}
    </details>
  );
}
