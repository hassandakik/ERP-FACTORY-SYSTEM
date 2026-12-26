import type { ContainerAuditEntry } from "@/pages/import-cycle-diagnostics/importCycleDiagnosticsTypes";
import type { DataTableColumn } from "@/components/ui/data-table";
import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
// Extracted from ./ImportCycleDiagnostics.tsx
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/ui/data-table";

import { Package } from "lucide-react";
import type { ImportCycleDiagnosticsModel } from "./ImportCycleDiagnosticsModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { importCycleDiagnosticsCatalog, importCycleDiagnosticsText } from "@/i18n/catalog/import-cycle-diagnostics";

const CONTAINER_TO_SUPPLIER_COLUMNS: DataTableColumn<ContainerAuditEntry>[] = [
  {
    id: "container",
    header: uiLabel("container"),
    headerClassName: "ps-4",
    className: "font-medium text-sm ps-4",
    cell: (container) => container.containerNumber,
  },
  {
    id: "supplier",
    header: uiLabel("supplier"),
    className: "text-sm",
    cell: (container) => container.supplierName,
  },
];

const ENTRIES_COLUMN: DataTableColumn<ContainerAuditEntry> = {
  id: "entries",
  header: uiLabel("entries"),
  align: "end",
  headerClassName: "pe-4",
  className: "text-sm pe-4",
  cell: (container) => container.voucherCount,
};

function importCycleContainerAuditCardColumns({
  m,
}: {
  m: ImportCycleDiagnosticsModel;
}): DataTableColumn<ContainerAuditEntry>[] {
  return [
    ...CONTAINER_TO_SUPPLIER_COLUMNS,
    {
      id: "total",
      header: uiLabel("total"),
      numeric: true,
      className: "font-mono text-sm",
      cell: (container) => m.formatAmount(container.grandTotal),
    },
    {
      id: "debits",
      header: uiLabel("debits"),
      numeric: true,
      className: "font-mono text-sm",
      cell: (container) => m.formatAmount(container.voucherDebits),
    },
    {
      id: "credits",
      header: uiLabel("credits"),
      numeric: true,
      className: "font-mono text-sm",
      cell: (container) => m.formatAmount(container.voucherCredits),
    },
    {
      id: "diff",
      header: importCycleDiagnosticsText("import-cycle-diagnostics.diff"),
      numeric: true,
      className: (container) => `font-mono text-sm ${container.hasDiscrepancy ? "text-destructive font-bold" : ""}`,
      cell: (container) => m.formatAmount(container.difference),
    },
    ENTRIES_COLUMN,
  ];
}

export function ImportCycleContainerAuditCard({ m }: { m: ImportCycleDiagnosticsModel }) {
  const { t } = useModuleTranslation(importCycleDiagnosticsCatalog);
  return (
    <>
      {m.auditData?.containerAudit && m.auditData.containerAudit.length > 0 && (
        <Card data-testid="container-audit-card">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Package className="h-4 w-4" />
              {t("import-cycle-diagnostics.containerOffloadAudit")}
              {m.auditData.containerAudit.filter((c) => c.hasDiscrepancy).length > 0 ? (
                <Badge variant="destructive">
                  {t("import-cycle-diagnostics.discrepancyCount", {
                    count: m.auditData.containerAudit.filter((c) => c.hasDiscrepancy).length,
                  })}
                </Badge>
              ) : (
                <Badge variant="outline" className="status-success">
                  {t("import-cycle-diagnostics.allBalanced")}
                </Badge>
              )}
            </CardTitle>
            <CardDescription>{t("import-cycle-diagnostics.voucherDebitsVsCredits")}</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <DataTable
              columns={importCycleContainerAuditCardColumns({ m })}
              rows={m.auditData.containerAudit}
              rowKey={(container) => container.containerId}
              rowProps={(container) => ({
                className: container.hasDiscrepancy ? "bg-destructive-soft" : "",
                "data-testid": `container-row-${container.containerId}`,
              })}
            />

            <div className="p-4 border-t flex items-center justify-between">
              <span className="text-sm font-semibold text-muted-foreground">
                {t("import-cycle-diagnostics.totalDiscrepancy")}
              </span>
              <span
                className={`font-mono text-sm font-bold ${m.auditData.containerAudit.reduce((s, c) => s + c.difference, 0) !== 0 ? "text-destructive" : "text-success-soft-foreground"}`}
              >
                {m.formatAmount(m.auditData.containerAudit.reduce((s, c) => s + c.difference, 0))}
              </span>
            </div>
            {m.auditData.containerAudit.filter((c) => c.hasDiscrepancy).length > 0 && (
              <div className="px-4 pb-4">
                <p className="text-xs text-muted-foreground">{t("import-cycle-diagnostics.containersInRedHave")}</p>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </>
  );
}
