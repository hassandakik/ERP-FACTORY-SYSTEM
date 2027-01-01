import type { ReactNode } from "react";
import { useErpPhoneLayout } from "@/hooks/use-erp-phone-layout";
// Extracted from ./LedgerMonthlySummary.tsx
import { drCrClass, creditPositiveBalanceClass } from "@/lib/balanceSide";
import { parseISO } from "date-fns";
import { ChevronRight } from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PhoneFilterRow } from "@/components/ui/phone-filter-row";
import { useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import { ledgerMonthlyColumns } from "../accounts/ledgerMonthlyColumnHeaders";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { monthlySummaryCatalog, monthlySummaryText } from "@/i18n/catalog/monthly-summary";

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
  const isPhone = useErpPhoneLayout();
  const columnHeaders = useLoadedTableColumnMenus(months, ledgerMonthlyColumns, scope, "ledger-monthly");
  const renderTableCell = () => monthlyCell(formatAmount, data);
  return (
    <Card>
      <LedgerMonthlyBalanceHeader data={data} formatShortDate={formatShortDate} formatAmount={formatAmount} />
      <CardContent className="pt-4">
        <p className="mb-3 text-xs text-muted-foreground">{t("monthly-summary.debitAndCreditShow")}</p>
        <MobileColumnFilters columnHeaders={columnHeaders} />
        <div className="border rounded-lg overflow-hidden">
          <Table mobileLayout="cards" data-mobile-card-density="compact">
            <TableHeader className="sticky top-0 z-30 bg-background">
              <TableRow className="bg-muted/50">
                <TableHead>
                  {isPhone ? ledgerMonthlyColumns.labels.month : columnHeaders.render("month", "desktop")}
                </TableHead>
                <TableHead className="text-end hidden sm:table-cell">
                  {isPhone ? ledgerMonthlyColumns.labels.debit : columnHeaders.render("debit", "desktop")}
                </TableHead>
                <TableHead className="text-end hidden sm:table-cell">
                  {isPhone ? ledgerMonthlyColumns.labels.credit : columnHeaders.render("credit", "desktop")}
                </TableHead>
                <TableHead className="text-end">
                  {isPhone ? ledgerMonthlyColumns.labels.net : columnHeaders.render("net", "desktop")}
                </TableHead>
                <TableHead className="text-end">{t("monthly-summary.closingBalance")}</TableHead>
                <TableHead className="w-8">
                  <span className="sr-only">{t("monthly-summary.viewTransactions")}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {/* Opening Balance */}
              <TableRow className="bg-muted/20">
                <TableCell className="font-medium">{t("monthly-summary.openingBalance")}</TableCell>
                <TableCell className="hidden sm:table-cell"></TableCell>
                <TableCell className="hidden sm:table-cell"></TableCell>
                <TableCell className={`text-end font-mono ${creditPositiveBalanceClass(data.openingBalance)}`}>
                  {formatAmount(Math.abs(data.openingBalance))}{" "}
                  {data.openingBalance === 0
                    ? "—"
                    : data.openingBalance > 0
                      ? t("monthly-summary.cr")
                      : t("monthly-summary.dr3")}
                </TableCell>
                <TableCell></TableCell>
              </TableRow>

              {/* Monthly rows */}
              {(() => {
                const startYear = parseISO(data.dateRange.startDate).getFullYear();
                const startMonthNum = parseISO(data.dateRange.startDate).getMonth() + 1;
                return columnHeaders.filteredRows.map((month) => {
                  const year = month.month >= startMonthNum ? startYear : startYear + 1;
                  return (
                    <TableRow
                      key={month.month}
                      className="cursor-pointer hover-elevate"
                      onClick={() => handleMonthClick(month.month, year)}
                      data-testid={`row-month-${month.month}`}
                    >
                      <TableCell className="font-medium">{month.monthName}</TableCell>
                      <TableCell className="text-end font-mono hidden sm:table-cell">
                        {month.debit > 0 ? formatAmount(month.debit) : ""}
                      </TableCell>
                      <TableCell className="text-end font-mono hidden sm:table-cell">
                        {month.credit > 0 ? formatAmount(month.credit) : ""}
                      </TableCell>
                      <TableCell
                        className={`text-end font-mono font-semibold ${month.debit === month.credit ? "text-muted-foreground" : drCrClass(month.debit > month.credit ? "Dr" : "Cr")}`}
                        data-testid={`net-month-${month.month}`}
                      >
                        {formatAmount(Math.abs(month.debit - month.credit))}{" "}
                        {month.debit === month.credit
                          ? "—"
                          : month.debit > month.credit
                            ? t("monthly-summary.dr3")
                            : t("monthly-summary.cr")}
                      </TableCell>
                      <TableCell className={`text-end font-mono ${creditPositiveBalanceClass(month.closingBalance)}`}>
                        {formatAmount(Math.abs(month.closingBalance))}{" "}
                        <span className="font-semibold">
                          {month.closingBalance === 0
                            ? "—"
                            : month.closingBalance > 0
                              ? t("monthly-summary.cr")
                              : t("monthly-summary.dr3")}
                        </span>
                      </TableCell>
                      <TableCell>
                        <ChevronRight className="h-4 w-4 text-muted-foreground rtl:-scale-x-100" />
                      </TableCell>
                    </TableRow>
                  );
                });
              })()}
              {/* Grand Total */}
              {renderTableCell()}
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  );
}

function monthlyCell(
  formatAmount: (amount: number | string | null | undefined) => string,
  data: LedgerMonthlySummaryData
) {
  return (
    <TableRow className="bg-primary/10 font-bold border-t-2">
      <TableCell>{monthlySummaryText("monthly-summary.grandTotal")}</TableCell>
      <TableCell className="text-end font-mono hidden sm:table-cell">{formatAmount(data.grandTotal.debit)}</TableCell>
      <TableCell className="text-end font-mono hidden sm:table-cell">{formatAmount(data.grandTotal.credit)}</TableCell>
      <TableCell
        className={`text-end font-mono ${data.grandTotal.debit === data.grandTotal.credit ? "text-muted-foreground" : drCrClass(data.grandTotal.debit > data.grandTotal.credit ? "Dr" : "Cr")}`}
      >
        {formatAmount(Math.abs(data.grandTotal.debit - data.grandTotal.credit))}{" "}
        {data.grandTotal.debit === data.grandTotal.credit
          ? "—"
          : data.grandTotal.debit > data.grandTotal.credit
            ? monthlySummaryText("monthly-summary.dr3")
            : monthlySummaryText("monthly-summary.cr")}
      </TableCell>
      <TableCell className={`text-end font-mono ${creditPositiveBalanceClass(data.grandTotal.closingBalance)}`}>
        {formatAmount(Math.abs(data.grandTotal.closingBalance))}{" "}
        <span className="font-semibold">
          {data.grandTotal.closingBalance === 0
            ? "—"
            : data.grandTotal.closingBalance > 0
              ? monthlySummaryText("monthly-summary.cr")
              : monthlySummaryText("monthly-summary.dr3")}
        </span>
      </TableCell>
      <TableCell></TableCell>
    </TableRow>
  );
}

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
