/**
 * AdvanceRow — extracted sub-component.
 *
 * Extracted from FactoryWorkerDetail.tsx during the Phase 4 god-file split.
 */
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { AdvanceRowProps, CashAccount } from "../types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";

export function AdvanceRow({ adv, isLoan, isExpanded, onToggleExpand, onRepay, formatDate, fmt }: AdvanceRowProps) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  const { data: cashAccounts } = useQuery<CashAccount[]>({
    queryKey: ["/api/factory/cash-accounts"],
    enabled: isExpanded,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });

  interface AdvanceRepaymentRow {
    id: number;
    amount: string | null;
    repaymentDate: string;
    cashAccountId?: number | null;
    notes?: string | null;
  }

  const { data: repayments } = useQuery<AdvanceRepaymentRow[]>({
    queryKey: ["/api/factory/advances", adv.id, "repayments"],
    queryFn: createQueryFn({ adv }),
    enabled: isExpanded,
  });

  const cashAccountMap = new Map((cashAccounts || []).map((a) => [a.id, a.name]));

  const repaymentsWithRunningBalance = (repayments || [])
    .slice()
    .sort((a, b) => new Date(a.repaymentDate).getTime() - new Date(b.repaymentDate).getTime())
    .reduce<Array<AdvanceRepaymentRow & { balanceAfter: number }>>((acc, r) => {
      const prevBal = acc.length > 0 ? acc[acc.length - 1].balanceAfter : parseFloat(adv.amount || "0");
      const balAfter = prevBal - parseFloat(r.amount || "0");
      acc.push({ ...r, balanceAfter: Math.max(0, balAfter) });
      return acc;
    }, [])
    .reverse();

  return (
    <>
      <TableRow data-testid={`row-worker-advance-${adv.id}`}>
        <TableCell className="px-2">
          <Button
            size="icon"
            variant="ghost"
            aria-label={t("factory-staff.repaymentHistory2")}
            aria-expanded={isExpanded}
            onClick={onToggleExpand}
            data-testid={`button-expand-advance-${adv.id}`}
          >
            {isExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4 rtl:-scale-x-100" />}
          </Button>
        </TableCell>
        <TableCell>{formatDate(adv.advanceDate)}</TableCell>
        <TableCell className="text-end font-mono">{fmt(adv.amount)}</TableCell>
        <TableCell className="text-end font-mono">{fmt(adv.remainingBalance)}</TableCell>
        <TableCell>
          <Badge
            variant="outline"
            className={
              isLoan
                ? "border-transparent bg-info-soft text-info-soft-foreground"
                : "border-transparent bg-muted text-muted-foreground text-foreground"
            }
            data-testid={`badge-advance-type-${adv.id}`}
          >
            {isLoan ? t("factory-staff.loan") : t("factory-staff.salaryDed2")}
          </Badge>
        </TableCell>
        <TableCell>
          <Badge
            variant="outline"
            className={
              adv.fullyPaid
                ? "border-success text-success-soft-foreground"
                : "border-warning text-warning-soft-foreground"
            }
          >
            {adv.fullyPaid ? t("factory-staff.paid") : t("factory-staff.outstanding")}
          </Badge>
        </TableCell>
        <TableCell className="text-sm text-muted-foreground">{adv.notes || "\u2014"}</TableCell>
        <TableCell>
          {onRepay && !adv.fullyPaid && Number(adv.remainingBalance) > 0 && (
            <Button size="sm" variant="outline" onClick={onRepay} data-testid={`button-repay-advance-${adv.id}`}>
              <RotateCcw className="h-3 w-3 me-1" /> {t("factory-staff.repay")}
            </Button>
          )}
        </TableCell>
      </TableRow>
      {isExpanded && (
        <TableRow>
          <TableCell colSpan={8} className="bg-muted/30 p-3">
            <div className="text-xs font-medium text-muted-foreground mb-2">{t("factory-staff.repaymentHistory")}</div>
            {repaymentsWithRunningBalance.length === 0 ? (
              <p className="text-xs text-muted-foreground">{t("factory-staff.noRepaymentsRecordedYet")}</p>
            ) : (
              <Table mobileLayout="cards">
                <TableHeader className="sticky top-0 z-30 bg-background">
                  <TableRow>
                    <TableHead className="text-xs">{t("factory-staff.date2")}</TableHead>
                    <TableHead className="text-xs text-end">{t("factory-staff.amount")}</TableHead>
                    <TableHead className="text-xs">{t("factory-staff.cashAccount")}</TableHead>
                    {isLoan && <TableHead className="text-xs text-end">{t("factory-staff.balanceAfter")}</TableHead>}
                    <TableHead className="text-xs">{t("factory-staff.notes")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {repaymentsWithRunningBalance.map((r) => (
                    <TableRow key={r.id} data-testid={`row-repayment-${r.id}`}>
                      <TableCell className="text-xs">{formatDate(r.repaymentDate)}</TableCell>
                      <TableCell className="text-xs text-end font-mono">{fmt(r.amount)}</TableCell>
                      <TableCell className="text-xs">
                        {r.cashAccountId ? cashAccountMap.get(r.cashAccountId) || `#${r.cashAccountId}` : "\u2014"}
                      </TableCell>
                      {isLoan && <TableCell className="text-xs text-end font-mono">{fmt(r.balanceAfter)}</TableCell>}
                      <TableCell className="text-xs text-muted-foreground">{r.notes || "\u2014"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </TableCell>
        </TableRow>
      )}
    </>
  );
}

function createQueryFn({ adv }: { adv: AdvanceRowProps["adv"] }) {
  return async () => {
    const res = await fetch(`/api/factory/advances/${adv.id}/repayments`, { credentials: "include" });
    if (!res.ok) return [];
    return res.json();
  };
}
