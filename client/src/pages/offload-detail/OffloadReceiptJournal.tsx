import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import { companyDataKey, frontendQueryPolicies } from "@/lib/frontendDataArchitecture";
import { DataTable } from "@/components/ui/data-table";
import { API } from "@/lib/api/endpoints";
import { formatUsd } from "@/lib/moneyDisplay";

type JournalEntry = {
  id: number;
  accountName: string | null;
  debitAmount: string | null;
  creditAmount: string | null;
};

/** Read the existing journal with the same company-scoped endpoint as Daybook. */
export function OffloadReceiptJournal({ companyId, journalId }: { companyId: number; journalId: number }) {
  const { selectedCompany } = useCompany();
  const [open, setOpen] = useState(false);
  const sameCompany = companyId === selectedCompany?.id;
  const { data, isPending, isError } = useQuery<JournalEntry[]>({
    queryKey: companyDataKey(
      `${API.vouchers.root.path}/${journalId}/view-entries`,
      companyId,
      "offload-receipt-journal"
    ),
    enabled: sameCompany && open,
    ...frontendQueryPolicies.live,
  });

  if (!sameCompany) return null;

  return (
    <details className="rounded-md border p-4" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="cursor-pointer font-medium">Offload accounting journal</summary>
      {open && isPending && <p role="status">Loading journal…</p>}
      {open && isError && <p role="status">The journal is not available in this view.</p>}
      {open && data && (
        <DataTable
          aria-label="Offload accounting journal"
          rows={data}
          rowKey={(entry) => entry.id}
          mobileLayout="scroll"
          columns={[
            { id: "account", header: "Account", cell: (entry) => entry.accountName ?? "Account entry" },
            { id: "debit", header: "Debit", numeric: true, cell: (entry) => formatUsd(entry.debitAmount ?? 0) },
            { id: "credit", header: "Credit", numeric: true, cell: (entry) => formatUsd(entry.creditAmount ?? 0) },
          ]}
        />
      )}
    </details>
  );
}
