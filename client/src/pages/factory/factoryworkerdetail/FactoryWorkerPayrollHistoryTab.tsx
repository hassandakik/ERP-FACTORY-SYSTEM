import { useCompany } from "@/contexts/CompanyContext";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
// Extracted from ./FactoryWorkerDetailTabs.tsx
import { DollarSign, Wrench, Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { PAYROLL_STATUS } from "./utils";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import type { useFactoryWorkerDetailViewTabs } from "./useFactoryWorkerDetailViewTabs";
import type { FactoryWorkerDetailModelProps } from "./FactoryWorkerDetailView";

type PayrollRow = NonNullable<FactoryWorkerDetailModelProps["model"]["payrolls"]>[number];
const day = (v: unknown) => (v ? (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10) : null);
const payrollColumns = defineLoadedTableColumns(
  ["period", "status", "paid"] as const,
  { period: "Period", status: "Status", paid: "Paid On" },
  { period: "text", status: "text", paid: "date" },
  {
    period: (r: PayrollRow) => [day(r.periodStart), day(r.periodEnd)].filter(Boolean).join(" – ") || null,
    status: (r: PayrollRow) => (PAYROLL_STATUS[r.status] || PAYROLL_STATUS.DRAFT).label,
    paid: (r: PayrollRow) => day(r.paidAt),
  }
);

export function FactoryWorkerPayrollHistoryTab({
  model,
}: {
  model: {
    model: FactoryWorkerDetailModelProps["model"];
    tabs: ReturnType<typeof useFactoryWorkerDetailViewTabs>;
    infoRow: (label: string, value: string | number | null | undefined, testId?: string) => React.ReactNode;
    worker: NonNullable<FactoryWorkerDetailModelProps["model"]["worker"]>;
  }["model"];
}) {
  const fmtNum = useDisplayUsdFormatter();
  const { selectedCompany } = useCompany();
  const rules = useToolbarColumnRules(
    model.payrollsLoading ? [] : (model.payrolls ?? []),
    payrollColumns,
    JSON.stringify([selectedCompany?.id, selectedCompany?.role, model.workerId, model.payrollsLoading]),
    "worker-payroll-history",
    "Payroll history filters"
  );
  return (
    <Card>
      <CardContent className="p-0">
        {model.payrollsLoading ? (
          <div className="p-4 space-y-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        ) : !model.payrolls?.length ? (
          <div className="text-center py-12 text-muted-foreground">
            <DollarSign className="mx-auto h-8 w-8 mb-3 opacity-30" />
            <p className="font-medium">No payroll records</p>
          </div>
        ) : (
          <div className="table-responsive">
            <div className="p-3">{rules.controls}</div>
            {rules.noMatches && (
              <p className="p-3 text-sm text-muted-foreground">No payroll records match the column filters.</p>
            )}
            <Table mobileLayout="cards">
              <TableHeader className="sticky top-0 z-30 bg-background">
                <TableRow>
                  <TableHead>Period</TableHead>
                  <TableHead className="text-end">Base</TableHead>
                  <TableHead className="text-end">Transport</TableHead>
                  <TableHead className="text-end">Bonus</TableHead>
                  <TableHead className="text-end">Advances</TableHead>
                  <TableHead className="text-end">Net</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Paid On</TableHead>
                  <TableHead></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rules.filteredRows.map((p) => {
                  const cfg = PAYROLL_STATUS[p.status] || PAYROLL_STATUS.DRAFT;
                  return (
                    <TableRow key={p.id} data-testid={`row-payroll-${p.id}`}>
                      <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                        {p.periodStart?.slice(0, 10)} – {p.periodEnd?.slice(0, 10)}
                      </TableCell>
                      <TableCell className="text-end font-mono text-sm">{fmtNum(p.baseSalary)}</TableCell>
                      <TableCell className="text-end font-mono text-sm">{fmtNum(p.transport || "0")}</TableCell>
                      <TableCell className="text-end font-mono text-sm">{fmtNum(p.bonuses)}</TableCell>
                      <TableCell className="text-end font-mono text-sm">{fmtNum(p.advances)}</TableCell>
                      <TableCell className="text-end font-mono text-sm font-semibold">{fmtNum(p.netSalary)}</TableCell>
                      <TableCell>
                        <Badge variant="outline" className={`text-xs ${cfg.className}`}>
                          {cfg.label}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {p.paidAt ? model.formatDate(p.paidAt) : "—"}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1">
                          <Button
                            size="icon"
                            variant="ghost"
                            onClick={() => model.setDetailPayrollId(p.id)}
                            data-testid={`button-detail-payroll-${p.id}`}
                            title="View details"
                          >
                            <Eye className="h-4 w-4 text-muted-foreground" />
                          </Button>
                          {model.canChangeExistingRecords && p.status !== "PAID" && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                model.setPayTargetId(p.id);
                                model.setPayCashAccountId("");
                                model.setPayOpen(true);
                              }}
                              data-testid={`button-pay-payroll-${p.id}`}
                            >
                              Pay
                            </Button>
                          )}
                          {model.canChangeExistingRecords &&
                            model.isDeveloper &&
                            (p.status === "PAID" || p.status === "APPROVED") &&
                            !p.cashAccountId && (
                              <Button
                                size="icon"
                                variant="ghost"
                                onClick={() => {
                                  model.setFixAcctTargetId(p.id);
                                  model.setFixAcctCashId("");
                                  model.setFixAcctOpen(true);
                                }}
                                data-testid={`button-fix-acct-${p.id}`}
                                title="Generate missing accounting entry"
                              >
                                <Wrench className="h-4 w-4 text-warning-soft-foreground" />
                              </Button>
                            )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
