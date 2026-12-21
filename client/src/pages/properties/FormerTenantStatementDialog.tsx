import { DataTable } from "@/components/ui/data-table";
import { readApiJson } from "@/lib/queryClientGetQueryFn";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ExportButton } from "@/components/export/ReportExportMenu";
import { LoadingState } from "@/components/ui/page-state";
import { useToast } from "@/hooks/use-toast";
import { downloadFromUrl, exportFileName } from "@/lib/exportFile";
import { printFormerRentalStatement } from "@/lib/printFormerRentalStatement";
import { voidAsync } from "@/lib/voidAsync";
import {
  formerStatementTables,
  type FormerTenant,
  type FormerRentalStatement,
  type StatementTable,
} from "@shared/formerRentalStatement";

const base = "/api/properties/rental/units";
const display = (value: string | number) =>
  typeof value === "number"
    ? value.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 })
    : value;

function StatementSection({ table }: { table: StatementTable }) {
  return (
    <section className="space-y-2">
      <h3 className="font-semibold">{table.title}</h3>
      <DataTable
        rows={table.rows}
        rowKey={(_, i) => i}
        emptyMessage="No recorded activity."
        columns={table.headers.map((header, index) => ({
          id: String(index),
          header,
          cell: (row: StatementTable["rows"][number]) => (
            <span className="whitespace-pre-wrap">{display(row[index])}</span>
          ),
        }))}
      />
    </section>
  );
}
export function FormerTenantStatementDialog({
  tenant,
  companyId,
  onClose,
}: {
  tenant: FormerTenant;
  companyId: number;
  onClose: () => void;
}) {
  const { data, isLoading, isError, refetch, exporting, excel, print } = useFormerStatement(tenant, companyId);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="max-w-5xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {tenant.tenantName} — {tenant.unitNumber}
          </DialogTitle>
        </DialogHeader>
        {isLoading ? (
          <LoadingState title="Loading statement…" />
        ) : isError || !data ? (
          <div role="alert" className="space-y-2">
            <p>Unable to load this historical statement.</p>
            <button className="underline" onClick={() => void refetch()}>
              Retry
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-muted-foreground text-sm">Ended contract · read-only</span>
              <ExportButton kind="excel" size="sm" busy={exporting} onClick={voidAsync(excel)} />
              <ExportButton kind="print" size="sm" onClick={print} />
            </div>
            {data.allocationMismatch && (
              <p role="alert" className="text-sm text-amber-600">
                Stored paid amounts differ from payment evidence. Review the historical ledger and payment activity
                separately.
              </p>
            )}
            {formerStatementTables(data).map((table) => (
              <StatementSection key={table.title} table={table} />
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function useFormerStatement(tenant: FormerTenant, companyId: number) {
  const { toast } = useToast();
  const [exporting, setExporting] = useState(false);
  const query = "?formerContractId=" + tenant.contractId;
  const { data, isLoading, isError, refetch } = useQuery<FormerRentalStatement>({
    queryKey: ["former-rental-statement", companyId, tenant.unitId, tenant.contractId],
    queryFn: async ({ signal }) => {
      const statement = (await readApiJson(base + "/" + tenant.unitId + "/detail" + query, {
        signal,
        on401: "throw",
      })) as FormerRentalStatement;
      if (
        statement.tenant.companyId !== companyId ||
        statement.tenant.contractId !== tenant.contractId ||
        statement.tenant.unitId !== tenant.unitId
      )
        throw new Error("Statement scope changed");
      return statement;
    },
  });
  const excel = async () => {
    setExporting(true);
    try {
      await downloadFromUrl(base + "/" + tenant.unitId + "/statement/export" + query, {
        fileName: exportFileName("former tenant " + tenant.tenantName + " " + tenant.contractId, "xlsx"),
      });
    } catch (error) {
      toast({
        title: "Export failed",
        description: error instanceof Error ? error.message : "Please retry",
        variant: "destructive",
      });
    } finally {
      setExporting(false);
    }
  };
  const print = () => {
    if (!data) return;
    printFormerRentalStatement(data, display);
  };
  return { data, isLoading, isError, refetch, exporting, excel, print };
}
