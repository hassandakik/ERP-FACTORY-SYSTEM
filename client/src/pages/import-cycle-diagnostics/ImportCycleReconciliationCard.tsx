// Extracted from ./ImportCycleDiagnostics.tsx
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/ui/data-table";
import { AlertTriangle, Database } from "lucide-react";
import type { ImportCycleDiagnosticsModel } from "./ImportCycleDiagnosticsModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { importCycleDiagnosticsCatalog } from "@/i18n/catalog/import-cycle-diagnostics";

type Reconciliation = NonNullable<NonNullable<ImportCycleDiagnosticsModel["auditData"]>["reconciliation"]>;

interface SectionProps {
  reconciliation: Reconciliation;
  formatAmount: ImportCycleDiagnosticsModel["formatAmount"];
}

function UncategorizedAccountsSection({ reconciliation, formatAmount }: SectionProps) {
  const { t } = useModuleTranslation(importCycleDiagnosticsCatalog);
  if (reconciliation.uncategorizedAccounts.length === 0) return null;
  return (
    <div className="p-4 border-t space-y-2">
      <h4 className="text-sm font-semibold flex items-center gap-2">
        <AlertTriangle className="h-4 w-4 text-warning-soft-foreground" />
        {t("import-cycle-diagnostics.uncategorisedAccounts")}
      </h4>
      {reconciliation.uncategorizedAccounts.map((account) => (
        <div key={account.accountId} className="flex items-center justify-between p-2 bg-muted rounded-md text-sm">
          <span className="flex items-center gap-2 flex-wrap">
            <span className="font-mono text-xs text-muted-foreground">{account.accountCode}</span>
            <span>{account.accountName}</span>
            <Badge variant="outline" className="text-xs">
              {account.parentType}
            </Badge>
          </span>
          <span
            className={`font-mono ${account.balance < 0 ? "text-destructive-soft-foreground" : "text-success-soft-foreground"}`}
          >
            {formatAmount(account.balance)}
          </span>
        </div>
      ))}
    </div>
  );
}

function ComponentAuditSection({ reconciliation, formatAmount }: SectionProps) {
  const { tNode, t } = useModuleTranslation(importCycleDiagnosticsCatalog);
  if (!reconciliation.componentAudit || reconciliation.componentAudit.length === 0) return null;
  return (
    <div className="border-t">
      <div className="px-4 py-2 bg-muted/40 flex items-center gap-2">
        <Database className="h-4 w-4 text-muted-foreground" />
        <span className="text-sm font-semibold">
          {tNode("import-cycle-diagnostics.componentAuditComponents", { count: reconciliation.componentAudit.length })}
        </span>
      </div>
      <DataTable
        wrapperClassName="rounded-none border-0"
        emptyMessage=""
        rows={reconciliation.componentAudit}
        rowKey={(comp) => comp.key}
        rowProps={(comp) => ({
          className: comp.variance && Math.abs(comp.variance) > 0.5 ? "bg-destructive-soft" : "",
          "data-testid": `audit-row-${comp.key}`,
        })}
        columns={[
          {
            id: "component",
            header: t("import-cycle-diagnostics.component"),
            phone: "title",
            headerClassName: "ps-4",
            className: "font-medium text-sm ps-4",
            cell: (comp) => comp.label,
          },
          {
            id: "value",
            header: t("import-cycle-diagnostics.value"),
            numeric: true,
            className: "font-mono text-sm",
            cell: (comp) => formatAmount(comp.value),
          },
          {
            id: "source",
            header: t("import-cycle-diagnostics.source"),
            cell: (comp) => (
              <Badge variant={comp.ledgerVerified ? "default" : "outline"} className="text-xs">
                {comp.source}
              </Badge>
            ),
          },
          {
            id: "ledgerSum",
            header: t("import-cycle-diagnostics.ledgerSum"),
            numeric: true,
            className: "font-mono text-sm",
            cell: (comp) => (comp.ledgerVerified ? formatAmount(comp.ledgerSum || 0) : "N/A"),
          },
          {
            id: "variance",
            header: t("import-cycle-diagnostics.variance"),
            numeric: true,
            headerClassName: "pe-4",
            className: (comp) =>
              `font-mono text-sm pe-4 ${comp.variance && Math.abs(comp.variance) > 0.5 ? "text-destructive font-bold" : ""}`,
            cell: (comp) => (comp.ledgerVerified ? formatAmount(comp.variance || 0) : "—"),
          },
        ]}
      />
    </div>
  );
}

export function ImportCycleReconciliationCard({ m }: { m: ImportCycleDiagnosticsModel }) {
  const { t } = useModuleTranslation(importCycleDiagnosticsCatalog);
  return (
    <>
      {m.auditData?.reconciliation && (
        <Card data-testid="card-reconciliation">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              {t("import-cycle-diagnostics.reconciliationAnalysis")}
              {m.auditData.reconciliation.significantVarianceCount > 0 ? (
                <Badge variant="destructive">
                  {t("import-cycle-diagnostics.varianceCount", {
                    count: m.auditData.reconciliation.significantVarianceCount,
                  })}
                </Badge>
              ) : (
                <Badge variant="outline" className="status-success">
                  {t("import-cycle-diagnostics.allMatched")}
                </Badge>
              )}
            </CardTitle>
            <CardDescription>{t("import-cycle-diagnostics.computedTotalsVsAccount")}</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <DataTable
              wrapperClassName="rounded-none border-0"
              emptyMessage=""
              rows={m.auditData.reconciliation.buckets.filter(
                (b) => b.computed !== 0 || b.fromAccounts !== 0 || b.variance !== 0
              )}
              rowKey={(bucket) => bucket.bucket}
              rowProps={(bucket) => ({
                className: Math.abs(bucket.variance) > 1 ? "bg-warning-soft" : "",
                "data-testid": `recon-row-${bucket.bucket}`,
              })}
              columns={[
                {
                  id: "bucket",
                  header: t("import-cycle-diagnostics.bucket"),
                  phone: "title",
                  headerClassName: "ps-4",
                  className: "font-medium text-sm ps-4",
                  cell: (bucket) => bucket.bucket,
                },
                {
                  id: "computed",
                  header: t("import-cycle-diagnostics.computed"),
                  numeric: true,
                  className: "font-mono text-sm",
                  cell: (bucket) => m.formatAmount(bucket.computed),
                },
                {
                  id: "fromAccounts",
                  header: t("import-cycle-diagnostics.fromAccounts"),
                  numeric: true,
                  className: "font-mono text-sm",
                  cell: (bucket) => m.formatAmount(bucket.fromAccounts),
                },
                {
                  id: "variance",
                  header: t("import-cycle-diagnostics.variance"),
                  numeric: true,
                  className: (bucket) =>
                    `font-mono text-sm ${Math.abs(bucket.variance) > 1 ? "text-destructive font-bold" : ""}`,
                  cell: (bucket) => m.formatAmount(bucket.variance),
                },
                {
                  id: "accounts",
                  header: t("import-cycle-diagnostics.accounts"),
                  numeric: true,
                  headerClassName: "pe-4",
                  className: "text-sm pe-4",
                  cell: (bucket) => bucket.accountsInBucket,
                },
              ]}
            />

            <UncategorizedAccountsSection reconciliation={m.auditData.reconciliation} formatAmount={m.formatAmount} />

            <ComponentAuditSection reconciliation={m.auditData.reconciliation} formatAmount={m.formatAmount} />
          </CardContent>
        </Card>
      )}
    </>
  );
}
