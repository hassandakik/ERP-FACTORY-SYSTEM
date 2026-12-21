import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ExportButton } from "@/components/export/ReportExportMenu";
import { LoadingState } from "@/components/ui/page-state";
import { useToast } from "@/hooks/use-toast";
import { downloadFromUrl, exportFileName } from "@/lib/exportFile";
import { printDocument } from "@/lib/printDocument";
import { voidAsync } from "@/lib/voidAsync";
import { formerStatementTables, type FormerTenant, type FormerRentalStatement, type StatementTable } from "@shared/formerRentalStatement";

const base = "/api/properties/rental/units";
const HTML_ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"' : "&quot;", "'": "&#39;" };
const escapeHtml = (value: string | number) => String(value).replace(/[&<>"']/g, c =>
  HTML_ENTITIES[c] ?? c);
const display = (value: string | number) => typeof value === "number" ? value.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 }) : value;

function StatementSection({ table }: { table: StatementTable }) {
  return <section className="space-y-2">
    <h3 className="font-semibold">{table.title}</h3>
    <div className="overflow-x-auto rounded-md border">
      <table className="w-full text-sm">
        <thead className="bg-muted/50"><tr>{table.headers.map(h => <th key={h} className="p-2 text-start whitespace-nowrap">{h}</th>)}</tr></thead>
        <tbody>{table.rows.length ? table.rows.map((row, i) => <tr key={i} className="border-t">{row.map((cell, n) =>
          <td key={n} className="p-2 whitespace-pre-wrap align-top">{display(cell)}</td>)}</tr>) :
          <tr><td colSpan={table.headers.length} className="p-3 text-muted-foreground">No recorded activity.</td></tr>}</tbody>
      </table>
    </div>
  </section>;
}
export function FormerTenantStatementDialog({ tenant, companyId, onClose }: { tenant: FormerTenant; companyId: number; onClose: () => void }) {
  const { toast } = useToast();
  const [exporting, setExporting] = useState(false);
  const query = "?formerContractId=" + tenant.contractId;
  const { data, isLoading, isError, refetch } = useQuery<FormerRentalStatement>({
    queryKey: ["former-rental-statement", companyId, tenant.unitId, tenant.contractId],
    queryFn: async ({ signal }) => {
      const response = await fetch(base + "/" + tenant.unitId + "/detail" + query, { credentials: "include", signal });
      if (!response.ok) throw new Error("Could not load former tenant statement");
      const statement = await response.json() as FormerRentalStatement;
      if (statement.tenant.companyId !== companyId || statement.tenant.contractId !== tenant.contractId || statement.tenant.unitId !== tenant.unitId) throw new Error("Statement scope changed");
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
      toast({ title: "Export failed", description: error instanceof Error ? error.message : "Please retry", variant: "destructive" });
    } finally { setExporting(false); }
  };
  const print = () => {
    if (!data) return;
    const html = formerStatementTables(data).map(t => "<h2>" + escapeHtml(t.title) + "</h2><table><thead><tr>" +
      t.headers.map(h => "<th>" + escapeHtml(h) + "</th>").join("") + "</tr></thead><tbody>" +
      t.rows.map(row => "<tr>" + row.map(c => "<td>" + escapeHtml(display(c)) + "</td>").join("") + "</tr>").join("") + "</tbody></table>").join("");
    printDocument("<!doctype html><html><head><meta charset='utf-8'><title>Former tenant statement</title><style>body{font:12px Arial;color:#111;padding:16px}table{width:100%;border-collapse:collapse;margin-bottom:18px}td,th{border:1px solid #ddd;padding:6px;text-align:left;white-space:pre-wrap}th{background:#eee}tr{break-inside:avoid}h2{font-size:15px}</style></head><body><h1>Former tenant statement</h1>" + html + "</body></html>");
  };
  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent className="max-w-5xl max-h-[90vh] overflow-y-auto">
      <DialogHeader><DialogTitle>{tenant.tenantName} — {tenant.unitNumber}</DialogTitle></DialogHeader>
      {isLoading ? <LoadingState title="Loading statement…" /> : isError || !data ?
        <div role="alert" className="space-y-2"><p>Unable to load this historical statement.</p><button className="underline" onClick={() => void refetch()}>Retry</button></div> :
        <div className="space-y-4">
          <div className="flex items-center gap-2 flex-wrap"><span className="text-muted-foreground text-sm">Ended contract · read-only</span>
            <ExportButton kind="excel" size="sm" busy={exporting} onClick={voidAsync(excel)} />
            <ExportButton kind="print" size="sm" onClick={print} />
          </div>
          {data.allocationMismatch && <p role="alert" className="text-sm text-amber-600">Stored paid amounts differ from payment evidence. Review the historical ledger and payment activity separately.</p>}
          {formerStatementTables(data).map(table => <StatementSection key={table.title} table={table} />)}
        </div>}
    </DialogContent>
  </Dialog>;
}
