// Extracted from ./ImportCycleDiagnostics.tsx
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/ui/data-table";
import { AlertTriangle, Database } from "lucide-react";
import type { ImportCycleDiagnosticsModel } from "./ImportCycleDiagnosticsModel";

export function ImportCycleReconciliationCard({ m }: { m: ImportCycleDiagnosticsModel }) {
  return (
    <>
      {m.diagnosticsData?.reconciliation && (
        <Card data-testid="card-reconciliation">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              Reconciliation Analysis
              {m.diagnosticsData.reconciliation.significantVarianceCount > 0 ? (
                <Badge variant="destructive">
                  {m.diagnosticsData.reconciliation.significantVarianceCount} Variance
                  {m.diagnosticsData.reconciliation.significantVarianceCount > 1 ? "s" : ""}
                </Badge>
              ) : (
                <Badge variant="outline" className="status-success">
                  All Matched
                </Badge>
              )}
            </CardTitle>
            <CardDescription>Computed totals vs account-level sums</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <DataTable
              wrapperClassName="rounded-none border-0"
              emptyMessage=""
              rows={m.diagnosticsData.reconciliation.buckets.filter(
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
                  header: "Bucket",
                  phone: "title",
                  headerClassName: "ps-4",
                  className: "font-medium text-sm ps-4",
                  cell: (bucket) => bucket.bucket,
                },
                {
                  id: "computed",
                  header: "Computed",
                  numeric: true,
                  className: "font-mono text-sm",
                  cell: (bucket) => m.formatAmount(bucket.computed),
                },
                {
                  id: "fromAccounts",
                  header: "From Accounts",
                  numeric: true,
                  className: "font-mono text-sm",
                  cell: (bucket) => m.formatAmount(bucket.fromAccounts),
                },
                {
                  id: "variance",
                  header: "Variance",
                  numeric: true,
                  className: (bucket) =>
                    `font-mono text-sm ${Math.abs(bucket.variance) > 1 ? "text-destructive font-bold" : ""}`,
                  cell: (bucket) => m.formatAmount(bucket.variance),
                },
                {
                  id: "accounts",
                  header: "Accounts",
                  numeric: true,
                  headerClassName: "pe-4",
                  className: "text-sm pe-4",
                  cell: (bucket) => bucket.accountsInBucket,
                },
              ]}
            />

            {m.diagnosticsData.reconciliation.uncategorizedAccounts.length > 0 && (
              <div className="p-4 border-t space-y-2">
                <h4 className="text-sm font-semibold flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-warning-soft-foreground" />
                  Uncategorised Accounts
                </h4>
                {m.diagnosticsData.reconciliation.uncategorizedAccounts.map((account) => (
                  <div
                    key={account.accountId}
                    className="flex items-center justify-between p-2 bg-muted rounded-md text-sm"
                  >
                    <span className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs text-muted-foreground">{account.accountCode}</span>
                      <span>{account.accountName}</span>
                      <Badge variant="outline" className="text-xs">
                        {account.parentType}
                      </Badge>
                    </span>
                    <span className={`font-mono ${account.balance < 0 ? "text-destructive-soft-foreground" : "text-success-soft-foreground"}`}>
                      {m.formatAmount(account.balance)}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {m.diagnosticsData.reconciliation.componentAudit &&
              m.diagnosticsData.reconciliation.componentAudit.length > 0 && (
                <div className="border-t">
                  <div className="px-4 py-2 bg-muted/40 flex items-center gap-2">
                    <Database className="h-4 w-4 text-muted-foreground" />
                    <span className="text-sm font-semibold">
                      Component Audit ({m.diagnosticsData.reconciliation.componentAudit.length} components)
                    </span>
                  </div>
                  <DataTable
                    wrapperClassName="rounded-none border-0"
                    emptyMessage=""
                    rows={m.diagnosticsData.reconciliation.componentAudit}
                    rowKey={(comp) => comp.key}
                    rowProps={(comp) => ({
                      className: comp.variance && Math.abs(comp.variance) > 0.5 ? "bg-destructive-soft" : "",
                      "data-testid": `audit-row-${comp.key}`,
                    })}
                    columns={[
                      {
                        id: "component",
                        header: "Component",
                        phone: "title",
                        headerClassName: "ps-4",
                        className: "font-medium text-sm ps-4",
                        cell: (comp) => comp.label,
                      },
                      {
                        id: "value",
                        header: "Value",
                        numeric: true,
                        className: "font-mono text-sm",
                        cell: (comp) => m.formatAmount(comp.value),
                      },
                      {
                        id: "source",
                        header: "Source",
                        cell: (comp) => (
                          <Badge variant={comp.ledgerVerified ? "default" : "outline"} className="text-xs">
                            {comp.source}
                          </Badge>
                        ),
                      },
                      {
                        id: "ledgerSum",
                        header: "Ledger Sum",
                        numeric: true,
                        className: "font-mono text-sm",
                        cell: (comp) => (comp.ledgerVerified ? m.formatAmount(comp.ledgerSum || 0) : "N/A"),
                      },
                      {
                        id: "variance",
                        header: "Variance",
                        numeric: true,
                        headerClassName: "pe-4",
                        className: (comp) =>
                          `font-mono text-sm pe-4 ${comp.variance && Math.abs(comp.variance) > 0.5 ? "text-destructive font-bold" : ""}`,
                        cell: (comp) => (comp.ledgerVerified ? m.formatAmount(comp.variance || 0) : "—"),
                      },
                    ]}
                  />
                </div>
              )}
          </CardContent>
        </Card>
      )}
    </>
  );
}
