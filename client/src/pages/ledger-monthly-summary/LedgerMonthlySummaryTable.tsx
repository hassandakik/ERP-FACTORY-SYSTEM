import type { ReactNode } from "react";
// Extracted from ./LedgerMonthlySummary.tsx
import { drCrClass, creditPositiveBalanceClass } from "@/lib/balanceSide";
import { parseISO } from "date-fns";
import { ChevronRight } from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { PhoneFilterRow } from "@/components/ui/phone-filter-row";
import { useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import { ledgerMonthlyColumns } from "../accounts/ledgerMonthlyColumnHeaders";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { monthlySummaryCatalog } from "@/i18n/catalog/monthly-summary";
import { DataTable } from "@/components/ui/data-table";

interface MonthlyData {
  month: number;
  monthName: string;
  debit: number;
  credit: number;
  closingBalance: number;
}

export interface LedgerMonthlySummaryData {
  account: {
    id: number;
    code: string;
    name: string;
  };
  openingBalance: number;
  months: MonthlyData[];
  grandTotal: {
    debit: number;
    credit: number;
    closingBalance: number;
  };
  dateRange: {
    startDate: string;
    endDate: string;
  };
  /** Read-only rental-subledger preview; never a replacement for posted GL. */
  rentServiceMonthPreview?: {
    kind: "non-posting-rental-subledger";
    months: Array<{ month: number; monthName: string; amount: number }>;
    total: number;
  } | null;
}

export function LedgerMonthlySummaryTable({
  data,
  formatShortDate,
  formatAmount,
  handleMonthClick,
  scope,
}: {
  data: LedgerMonthlySummaryData;
  formatShortDate: (date: Date | string) => string;
  formatAmount: (amount: number | string | null | undefined) => string;
  handleMonthClick: (month: number, year: number) => void;
  scope: string;
}) {
  const { t } = useModuleTranslation(monthlySummaryCatalog);
  const months = Array.isArray(data.months) ? data.months : [];
  const columnHeaders = useLoadedTableColumnMenus(months, ledgerMonthlyColumns, scope, "ledger-monthly");
  return (
    <Card>
      <LedgerMonthlyBalanceHeader data={data} formatShortDate={formatShortDate} formatAmount={formatAmount} />
      <CardContent className="pt-4">
        <p className="mb-3 text-xs text-muted-foreground">{t("monthly-summary.debitAndCreditShow")}</p>
        <MobileColumnFilters columnHeaders={columnHeaders} />
        <div className="border rounded-lg overflow-hidden">
          <MonthlyTable
            data={data}
            months={columnHeaders.filteredRows}
            formatAmount={formatAmount}
            handleMonthClick={handleMonthClick}
            renderHeader={(field) => columnHeaders.render(field, "desktop")}
          />
        </div>
      </CardContent>
    </Card>
  );
}

type MonthlyLine = { kind: "opening" | "total" } | { kind: "month"; month: MonthlyData };
type MonthlyField = keyof typeof ledgerMonthlyColumns.labels;

/** The amount without its sign, then the side it belongs to. */
function SidedAmount({ amount, side, strong }: { amount: string; side: "Dr" | "Cr" | null; strong?: boolean }) {
  const { t } = useModuleTranslation(monthlySummaryCatalog);
  const label = side === null ? "—" : side === "Cr" ? t("monthly-summary.cr") : t("monthly-summary.dr3");
  return (
    <>
      {amount} {strong ? <span className="font-semibold">{label}</span> : label}
    </>
  );
}

/** Balances here are credit-positive. */
const balanceSide = (balance: number): "Dr" | "Cr" | null => (balance === 0 ? null : balance > 0 ? "Cr" : "Dr");

function MonthlyTable({
  data,
  months,
  formatAmount,
  handleMonthClick,
  renderHeader,
}: Pick<Parameters<typeof LedgerMonthlySummaryTable>[0], "data" | "formatAmount" | "handleMonthClick"> & {
  months: MonthlyData[];
  renderHeader: (field: MonthlyField) => ReactNode;
}) {
  const { t } = useModuleTranslation(monthlySummaryCatalog);
  const start = parseISO(data.dateRange.startDate);
  const openMonth = ({ month }: MonthlyData) =>
    handleMonthClick(month, month >= start.getMonth() + 1 ? start.getFullYear() : start.getFullYear() + 1);
  const lines: MonthlyLine[] = [
    { kind: "opening" },
    ...months.map((month) => ({ kind: "month" as const, month })),
    { kind: "total" },
  ];
  const movementOf = (line: MonthlyLine) => {
    const { debit, credit } = line.kind === "month" ? line.month : data.grandTotal;
    return { net: debit - credit, side: balanceSide(credit - debit) };
  };
  const amountColumn = (side: "debit" | "credit") => ({
    id: side,
    header: ledgerMonthlyColumns.labels[side],
    headerMenu: renderHeader(side),
    numeric: true,
    className: "font-mono",
    cell: (line: MonthlyLine) => {
      if (line.kind === "total") return formatAmount(data.grandTotal[side]);
      return line.kind === "month" && line.month[side] > 0 ? formatAmount(line.month[side]) : "";
    },
  });
  return (
    <DataTable
      rows={lines}
      rowKey={(line) => (line.kind === "month" ? line.month.month : line.kind)}
      rowProps={(line) =>
        line.kind === "month"
          ? {
              className: "cursor-pointer hover-elevate",
              onClick: () => openMonth(line.month),
              "data-testid": `row-month-${line.month.month}`,
            }
          : { className: line.kind === "opening" ? "bg-muted/20" : "bg-primary/10 font-bold border-t-2" }
      }
      columns={[
        {
          id: "month",
          header: ledgerMonthlyColumns.labels.month,
          headerMenu: renderHeader("month"),
          className: "font-medium",
          cell: (line) => {
            if (line.kind === "month") return line.month.monthName;
            return line.kind === "opening" ? t("monthly-summary.openingBalance") : t("monthly-summary.grandTotal");
          },
        },
        amountColumn("debit"),
        amountColumn("credit"),
        {
          id: "net",
          header: ledgerMonthlyColumns.labels.net,
          headerMenu: renderHeader("net"),
          numeric: true,
          cellProps: (line) => (line.kind === "month" ? { "data-testid": `net-month-${line.month.month}` } : {}),
          className: (line) => {
            if (line.kind === "opening") return `font-mono ${creditPositiveBalanceClass(data.openingBalance)}`;
            const { side } = movementOf(line);
            const tone = side === null ? "text-muted-foreground" : drCrClass(side);
            return `font-mono ${line.kind === "month" ? "font-semibold" : ""} ${tone}`;
          },
          cell: (line) => {
            if (line.kind === "opening")
              return (
                <SidedAmount
                  amount={formatAmount(Math.abs(data.openingBalance))}
                  side={balanceSide(data.openingBalance)}
                />
              );
            const { net, side } = movementOf(line);
            return <SidedAmount amount={formatAmount(Math.abs(net))} side={side} />;
          },
        },
        {
          id: "closing",
          header: t("monthly-summary.closingBalance"),
          numeric: true,
          colSpan: (line) => (line.kind === "opening" ? 0 : 1),
          className: (line) =>
            `font-mono ${line.kind === "opening" ? "" : creditPositiveBalanceClass(closingOf(line, data))}`,
          cell: (line) => (
            <SidedAmount
              amount={formatAmount(Math.abs(closingOf(line, data)))}
              side={balanceSide(closingOf(line, data))}
              strong
            />
          ),
        },
        {
          id: "open",
          header: "",
          label: t("monthly-summary.viewTransactions"),
          width: "2rem",
          phone: "hidden",
          cellProps: (line) => (line.kind === "opening" ? { colSpan: 2 } : {}),
          cell: (line) =>
            line.kind === "month" && <ChevronRight className="h-4 w-4 text-muted-foreground rtl:-scale-x-100" />,
        },
      ]}
    />
  );
}

const closingOf = (line: MonthlyLine, data: LedgerMonthlySummaryData) =>
  line.kind === "month" ? line.month.closingBalance : data.grandTotal.closingBalance;

function MobileColumnFilters({
  columnHeaders,
}: {
  columnHeaders: { render: (field: keyof typeof ledgerMonthlyColumns.labels, surface: "mobile") => ReactNode };
}) {
  return (
    <PhoneFilterRow className="mb-2 sm:hidden phone-land:flex" data-testid="ledger-monthly-mobile-column-filters">
      {columnHeaders.render("month", "mobile")}
      {columnHeaders.render("debit", "mobile")}
      {columnHeaders.render("credit", "mobile")}
      {columnHeaders.render("net", "mobile")}
    </PhoneFilterRow>
  );
}

function LedgerMonthlyBalanceHeader({
  data,
  formatShortDate,
  formatAmount,
}: Pick<Parameters<typeof LedgerMonthlySummaryTable>[0], "data" | "formatShortDate" | "formatAmount">) {
  const { t, tNode } = useModuleTranslation(monthlySummaryCatalog);
  return (
    <CardHeader className="pb-0">
      <div className="flex justify-between items-start">
        <div>
          <p className="text-sm text-muted-foreground">{data.account.name}</p>
          <p className="text-xs text-muted-foreground">
            {tNode("monthly-summary.to", {
              startDate: formatShortDate(data.dateRange.startDate),
              endDate: formatShortDate(data.dateRange.endDate),
            })}
          </p>
        </div>
        <div className="text-end">
          <p className="text-sm text-muted-foreground">{t("monthly-summary.closingBalance")}</p>
          <p
            className={`text-xl font-bold font-mono ${creditPositiveBalanceClass(data.grandTotal.closingBalance)}`}
            data-testid="text-closing-balance"
          >
            {formatAmount(Math.abs(data.grandTotal.closingBalance))}{" "}
            <span className={creditPositiveBalanceClass(data.grandTotal.closingBalance)}>
              {data.grandTotal.closingBalance === 0
                ? "—"
                : data.grandTotal.closingBalance > 0
                  ? t("monthly-summary.cr")
                  : t("monthly-summary.dr3")}
            </span>
          </p>
        </div>
      </div>
    </CardHeader>
  );
}
