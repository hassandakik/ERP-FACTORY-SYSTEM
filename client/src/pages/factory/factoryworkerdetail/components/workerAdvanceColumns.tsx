/** Columns of a worker's advances, and the repayment history an advance opens (./../FactoryWorkerAdvancesPanelCardSectionCardContent.tsx). */
import { FACTORY_ADVANCE_PATHS } from "@/lib/api/factoryAdvancePaths";
import { getAdvanceRepayments } from "@/lib/api/getAdvanceRepayments";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { AdvanceRowProps, CashAccount } from "../types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog, factoryStaffText } from "@/i18n/catalog/factory-staff";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { type ReactNode } from "react";

type Advance = AdvanceRowProps["adv"];
/** A heading above one type of advance, or one advance. */
export type AdvanceTableRow = { kind: "heading"; id: string; title: ReactNode } | { kind: "advance"; adv: Advance };

type AdvanceColumn = DataTableColumn<AdvanceTableRow>;

export const isLoan = (adv: Advance) => adv.repaymentType === "manual_repayment";

const onlyAdvances = (row: AdvanceTableRow) => (row.kind === "heading" ? 0 : 1);

/** A column of the advances; the heading row spans the whole table. */
function advanceColumn(
  column: Omit<AdvanceColumn, "cell" | "className" | "colSpan"> & {
    className?: string;
    cell: (adv: Advance) => ReactNode;
  }
): AdvanceColumn {
  return { ...column, colSpan: onlyAdvances, cell: (row) => row.kind === "advance" && column.cell(row.adv) };
}

interface AdvanceRepaymentRow {
  id: number;
  amount: string | null;
  repaymentDate: string;
  cashAccountId?: number | null;
  notes?: string | null;
}

export function AdvanceRepayments({ adv, formatDate, fmt }: Pick<AdvanceRowProps, "adv" | "formatDate" | "fmt">) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  const { data: cashAccounts } = useQuery<CashAccount[]>({
    queryKey: [FACTORY_ADVANCE_PATHS.cashAccounts],
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });

  const { data: repayments } = useQuery<AdvanceRepaymentRow[]>({
    queryKey: [FACTORY_ADVANCE_PATHS.list, adv.id, "repayments"],
    queryFn: () => getAdvanceRepayments(adv.id),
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
    <div className="bg-muted/30 p-3">
      <div className="text-xs font-medium text-muted-foreground mb-2">{t("factory-staff.repaymentHistory")}</div>
      <DataTable
        columns={[
          {
            id: "date",
            header: t("factory-staff.date2"),
            className: "text-xs",
            cell: (r) => formatDate(r.repaymentDate),
          },
          {
            id: "amount",
            header: t("factory-staff.amount"),
            numeric: true,
            className: "text-xs font-mono",
            cell: (r) => fmt(r.amount),
          },
          {
            id: "cashAccount",
            header: t("factory-staff.cashAccount"),
            className: "text-xs",
            cell: (r) => (r.cashAccountId ? cashAccountMap.get(r.cashAccountId) || `#${r.cashAccountId}` : "—"),
          },
          isLoan(adv) && {
            id: "balanceAfter",
            header: t("factory-staff.balanceAfter"),
            numeric: true,
            className: "text-xs font-mono",
            cell: (r) => fmt(r.balanceAfter),
          },
          {
            id: "notes",
            header: t("factory-staff.notes"),
            className: "text-xs text-muted-foreground",
            cell: (r) => r.notes || "—",
          },
        ]}
        rows={repaymentsWithRunningBalance}
        rowKey={(r) => r.id}
        rowProps={(r) => ({ "data-testid": `row-repayment-${r.id}` })}
        emptyMessage={t("factory-staff.noRepaymentsRecordedYet")}
      />
    </div>
  );
}

function AdvanceExpandButton({
  adv,
  isExpanded,
  onToggleExpand,
}: Pick<AdvanceRowProps, "adv" | "isExpanded" | "onToggleExpand">) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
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
  );
}

function RepayButton({ adv, onRepay }: { adv: Advance; onRepay: (adv: Advance) => void }) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <Button size="sm" variant="outline" onClick={() => onRepay(adv)} data-testid={`button-repay-advance-${adv.id}`}>
      <RotateCcw className="h-3 w-3 me-1" /> {t("factory-staff.repay")}
    </Button>
  );
}

export function workerAdvanceColumns({
  t,
  fmt,
  formatDate,
  expandedAdvanceId,
  setExpandedAdvanceId,
  onRepay,
}: Pick<AdvanceRowProps, "fmt" | "formatDate"> & {
  t: typeof factoryStaffText;
  expandedAdvanceId: number | null;
  setExpandedAdvanceId: (id: number | null) => void;
  /** Left out for roles that cannot change records. */
  onRepay?: (adv: Advance) => void;
}): AdvanceColumn[] {
  return [
    {
      id: "expand",
      header: "",
      label: t("factory-staff.repaymentHistory"),
      width: "2rem",
      phone: "actions",
      className: "px-2",
      colSpan: onlyAdvances,
      cell: (row) =>
        row.kind === "advance" && (
          <AdvanceExpandButton
            adv={row.adv}
            isExpanded={expandedAdvanceId === row.adv.id}
            onToggleExpand={() => setExpandedAdvanceId(expandedAdvanceId === row.adv.id ? null : row.adv.id)}
          />
        ),
    },
    {
      id: "date",
      header: t("factory-staff.date2"),
      phone: "title",
      colSpan: (row) => (row.kind === "heading" ? 8 : 1),
      className: (row) =>
        row.kind === "heading" ? "bg-muted/50 py-1.5 px-3 text-xs font-semibold text-muted-foreground" : undefined,
      cell: (row) => (row.kind === "heading" ? row.title : formatDate(row.adv.advanceDate)),
    },
    advanceColumn({
      id: "amount",
      header: t("factory-staff.amount"),
      numeric: true,
      className: "font-mono",
      cell: (adv) => fmt(adv.amount),
    }),
    advanceColumn({
      id: "remaining",
      header: t("factory-staff.remaining2"),
      numeric: true,
      className: "font-mono",
      cell: (adv) => fmt(adv.remainingBalance),
    }),
    ...advanceDetailColumns(t),
    advanceColumn({
      id: "actions",
      header: "",
      label: t("factory-staff.actions"),
      width: "6rem",
      phone: "actions",
      cell: (adv) =>
        onRepay && !adv.fullyPaid && Number(adv.remainingBalance) > 0 && <RepayButton adv={adv} onRepay={onRepay} />,
    }),
  ];
}

function advanceDetailColumns(t: typeof factoryStaffText): AdvanceColumn[] {
  return [
    advanceColumn({
      id: "type",
      header: t("factory-staff.type"),
      cell: (adv) => (
        <Badge
          variant="outline"
          className={
            isLoan(adv)
              ? "border-transparent bg-info-soft text-info-soft-foreground"
              : "border-transparent bg-muted text-muted-foreground text-foreground"
          }
          data-testid={`badge-advance-type-${adv.id}`}
        >
          {isLoan(adv) ? t("factory-staff.loan") : t("factory-staff.salaryDed2")}
        </Badge>
      ),
    }),
    advanceColumn({
      id: "status",
      header: t("factory-staff.status"),
      cell: (adv) => (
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
      ),
    }),
    advanceColumn({
      id: "notes",
      header: t("factory-staff.notes"),
      className: "text-sm text-muted-foreground",
      cell: (adv) => adv.notes || "—",
    }),
  ];
}
