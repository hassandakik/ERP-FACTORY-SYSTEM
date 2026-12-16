import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import { companyDataKey, frontendQueryPolicies } from "@/lib/frontendDataArchitecture";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

type JournalEntry = {
  id: number;
  accountName: string | null;
  debitAmount: string | null;
  creditAmount: string | null;
};

const bookedUsd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

/** Read the existing journal with the same company-scoped endpoint as Daybook. */
export function OffloadReceiptJournal({ companyId, journalId }: { companyId: number; journalId: number }) {
  const { selectedCompany } = useCompany();
  const [open, setOpen] = useState(false);
  const sameCompany = companyId === selectedCompany?.id;
  const { data, isPending, isError } = useQuery<JournalEntry[]>({
    queryKey: companyDataKey(`/api/vouchers/${journalId}/view-entries`, companyId, "offload-receipt-journal"),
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
        <Table aria-label="Offload accounting journal">
          <TableHeader>
            <TableRow>
              <TableHead>Account</TableHead>
              <TableHead className="text-end">Debit</TableHead>
              <TableHead className="text-end">Credit</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.map((entry) => (
              <TableRow key={entry.id}>
                <TableCell>{entry.accountName ?? "Account entry"}</TableCell>
                <TableCell className="text-end">{bookedUsd.format(Number(entry.debitAmount ?? 0))}</TableCell>
                <TableCell className="text-end">{bookedUsd.format(Number(entry.creditAmount ?? 0))}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </details>
  );
}
